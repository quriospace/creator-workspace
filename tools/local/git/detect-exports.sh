
#!/usr/bin/env bash

ROOT="${1:-.}"

node - "$ROOT" <<'NODE'
const fs = require("fs");
const path = require("path");

let ts;
try {
  ts = require("typescript");
} catch {
  console.error("Run: npm install -D typescript");
  process.exit(1);
}

const root = path.resolve(process.argv[2]);

const SKIP = new Set([
  "node_modules", ".git", "dist", "build", "coverage"
]);

const EXTENSIONS = [
  ".mjs", ".js", ".cjs", ".mts", ".ts", ".cts", ".jsx", ".tsx"
];

function findIndexes(dir, results = []) {
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || SKIP.has(entry.name)) continue;

    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      findIndexes(full, results);
    } else if (/^index\.(mjs|js|cjs|mts|ts|cts|jsx|tsx)$/.test(entry.name)
        && full.split(path.sep).includes("src")) {
      results.push(full);
    }
  }

  return results;
}

function classify(file) {
  const code = fs.readFileSync(file, "utf8");
  const source = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS
  );

  let definitions = 0;
  let reexports = 0;
  let localExports = 0;
  let implementationStatements = 0;

  for (const node of source.statements) {
    if (ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) {
        reexports++;
      } else {
        localExports++;
      }
      continue;
    }

    if (ts.isExportAssignment(node)) {
      definitions++;
      continue;
    }

    const modifiers = ts.canHaveModifiers(node)
      ? ts.getModifiers(node) || []
      : [];

    const exported = modifiers.some(
      m => m.kind === ts.SyntaxKind.ExportKeyword
    );

    if (exported) {
      definitions++;
    }

    // Actual executable statements at module level.
    if (
      ts.isExpressionStatement(node) ||
      ts.isVariableStatement(node) ||
      ts.isIfStatement(node) ||
      ts.isForStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isTryStatement(node)
    ) {
      implementationStatements++;
    }
  }

  // A thin wrapper contains re-exports without actual definitions.
  const thin = reexports > 0 &&
    definitions === 0 &&
    implementationStatements === 0;

  return {
    type: thin ? "THIN WRAPPER" : "FULL IMPLEMENTATION",
    definitions,
    reexports,
    localExports,
    implementationStatements
  };
}

const indexes = findIndexes(root);

const report = {
  thin: [],
  full: []
};

for (const file of indexes) {
  const result = classify(file);
  const item = {
    index: path.relative(root, file),
    ...result
  };

  if (result.type === "THIN WRAPPER") {
    report.thin.push(item);
  } else {
    report.full.push(item);
  }
}

const total = indexes.length;
const percentage = n =>
  total ? ((n / total) * 100).toFixed(1) + "%" : "0%";

console.log("\n");
console.log("==============================================");
console.log("          PACKAGE INDEX ANALYSIS");
console.log("==============================================");

console.log(`Total index files       : ${total}`);
console.log(`Thin wrapper indexes    : ${report.thin.length} (${percentage(report.thin.length)})`);
console.log(`Full implementation     : ${report.full.length} (${percentage(report.full.length)})`);

console.log("\n----------------------------------------------");
console.log("THIN WRAPPER INDEXES");
console.log("----------------------------------------------");

for (const item of report.thin) {
  console.log(`\n${item.index}`);
  console.log(`  Re-exports: ${item.reexports}`);
}

console.log("\n----------------------------------------------");
console.log("FULL IMPLEMENTATION INDEXES");
console.log("----------------------------------------------");

for (const item of report.full) {
  console.log(`\n${item.index}`);
  console.log(`  Definitions: ${item.definitions}`);
  console.log(`  Re-exports: ${item.reexports}`);
  console.log(`  Local exports: ${item.localExports}`);
}

console.log("\n==============================================");
console.log("                  END REPORT");
console.log("==============================================");
NODE
