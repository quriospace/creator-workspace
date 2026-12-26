import assert from "node:assert/strict";
import test from "node:test";
import { parseCommandInvocation, parseCommandText } from "../src/command-text.mjs";

test("parses cw commands and quoted arguments without shell evaluation", () => {
  assert.deepEqual(parseCommandText('cw deploy --app "packages/apps/idea garden" --profile preview'), ["deploy", "--app", "packages/apps/idea garden", "--profile", "preview"]);
  assert.deepEqual(parseCommandText("/cw workflow migrate plan --app idea-garden"), ["workflow", "migrate", "plan", "--app", "idea-garden"]);
  assert.deepEqual(parseCommandText("cw test --app 'idea garden'"), ["test", "--app", "idea garden"]);
});

test("rejects command text without a prefix, multiline text and shell operators", () => {
  assert.throws(() => parseCommandText("deploy --app idea-garden"), /begin with cw/);
  assert.throws(() => parseCommandText("cw test\ncw deploy"), /single line/);
  assert.throws(() => parseCommandText("cw deploy --app idea-garden; rm -rf /"), /Shell operators/);
  assert.throws(() => parseCommandText('cw deploy --app "idea-garden'), /unclosed quote/);
  assert.throws(() => parseCommandText("cw test \\"), /incomplete escape/);
});

test("command adapter accepts prepare, execute and run lifecycle modes", () => {
  assert.deepEqual(parseCommandInvocation(["prepare", "--text", "cw test --app idea-garden"]), { mode: "prepare", text: "cw test --app idea-garden" });
  assert.throws(() => parseCommandInvocation(["execute", "--text"]), /Use command prepare/);
  assert.deepEqual(parseCommandInvocation(["run", "--text", "cw test"]), { mode: "run", text: "cw test" });
  assert.throws(() => parseCommandInvocation(["shell", "--text", "cw test"]), /Use command prepare/);
});
