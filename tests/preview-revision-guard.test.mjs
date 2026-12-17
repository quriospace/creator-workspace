import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const previewWorkflow = read(".github/workflows/deploy-preview.yml");
const validationWorkflow = read(".github/workflows/validate-workspace.yml");

function extractFunction(source, declaration) {
  const start = source.indexOf(declaration);
  assert.notEqual(start, -1, declaration + " must remain in the trusted Preview workflow");
  const open = source.indexOf("{", start);
  assert.notEqual(open, -1, "function body must exist");
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  assert.fail("unterminated function declaration: " + declaration);
}

const guardSource = extractFunction(previewWorkflow, "function assertValidatedRevision(");
const assertValidatedRevision = vm.runInNewContext("(" + guardSource + ")");

const validatedHead = "a".repeat(40);
const validatedBase = "c".repeat(40);
const matchingRevisions = [validatedHead, validatedHead, validatedBase, validatedBase];

test("Preview pre-checkout guard accepts matching validated HEAD and base SHAs", () => {
  assert.doesNotThrow(() => assertValidatedRevision(...matchingRevisions));
});

test("Preview pre-checkout guard rejects a changed PR HEAD", () => {
  assert.throws(
    () => assertValidatedRevision(validatedHead, "b".repeat(40), validatedBase, validatedBase),
    /HEAD or base changed/
  );
});

test("Preview pre-checkout guard rejects a changed PR base", () => {
  assert.throws(
    () => assertValidatedRevision(validatedHead, validatedHead, validatedBase, "d".repeat(40)),
    /HEAD or base changed/
  );
});

test("Preview pre-checkout guard rejects invalid or missing values in every SHA position", () => {
  const invalidShas = [undefined, null, "", "not-a-sha", "a".repeat(39), "g".repeat(40), Object("a".repeat(40))];
  for (let position = 0; position < matchingRevisions.length; position += 1) {
    for (const invalid of invalidShas) {
      const revisions = [...matchingRevisions];
      revisions[position] = invalid;
      assert.throws(
        () => assertValidatedRevision(...revisions),
        /HEAD or base changed/,
        "SHA position " + position + " should reject " + String(invalid)
      );
    }
  }
});

test("Preview workflow wires the tested guard before checkout and rechecks freshness before deployment", () => {
  assert.match(previewWorkflow, /VALIDATED_HEAD_SHA: \$\{\{ needs\.validation\.outputs\.validated_head_sha \}\}/);
  assert.match(previewWorkflow, /VALIDATED_BASE_SHA: \$\{\{ needs\.validation\.outputs\.validated_base_sha \}\}/);
  assert.match(previewWorkflow, /assertValidatedRevision\(process\.env\.VALIDATED_HEAD_SHA, pr\.head\.sha, process\.env\.VALIDATED_BASE_SHA, pr\.base\.sha\)/);

  const guardStep = previewWorkflow.indexOf("Resolve one requested project and the exact prospective merge");
  const guardCall = previewWorkflow.indexOf("assertValidatedRevision(process.env.VALIDATED_HEAD_SHA, pr.head.sha, process.env.VALIDATED_BASE_SHA, pr.base.sha)");
  const checkout = previewWorkflow.indexOf("uses: actions/checkout@v4");
  assert.ok(guardStep >= 0 && guardCall > guardStep && checkout > guardCall, "the tested guard must run before checkout");
  assert.doesNotMatch(previewWorkflow.slice(0, checkout), /actions\/checkout@v4/);

  assert.match(validationWorkflow, /Validated PR base SHA: " \+ process\.env\.PR_BASE_SHA/);
  assert.match(validationWorkflow, /pr\.base\.sha !== process\.env\.PR_BASE_SHA/);
  assert.match(previewWorkflow, /latest\.output\?\.summary\?\.match\(\/Validated PR base SHA:/);
  assert.match(previewWorkflow, /core\.setOutput\("validated_base_sha",\s*validatedBaseSha\)/);
  assert.match(previewWorkflow, /base_sha: \$\{\{ steps\.request\.outputs\.base_sha \}\}/);
  assert.match(previewWorkflow, /EXPECTED_HEAD_SHA: \$\{\{ needs\.build\.outputs\.head_sha \}\}/);
  assert.match(previewWorkflow, /EXPECTED_BASE_SHA: \$\{\{ needs\.build\.outputs\.base_sha \}\}/);
  assert.match(previewWorkflow, /EXPECTED_MERGE_SHA: \$\{\{ needs\.build\.outputs\.merge_sha \}\}/);
  assert.match(previewWorkflow, /pr\.head\.sha !== process\.env\.EXPECTED_HEAD_SHA/);
  assert.match(previewWorkflow, /pr\.base\.sha !== process\.env\.EXPECTED_BASE_SHA/);
  assert.match(previewWorkflow, /pr\.merge_commit_sha !== process\.env\.EXPECTED_MERGE_SHA/);

  const deployGuard = previewWorkflow.indexOf("Reject a stale or closed PR before using Preview credentials");
  const deployStep = previewWorkflow.indexOf("Deploy the validated artifact to the isolated PR Preview");
  assert.ok(deployGuard >= 0 && deployStep > deployGuard, "deployment freshness guard must precede deployment");
  assert.match(previewWorkflow, /  deploy:\n    needs: build/);
});
