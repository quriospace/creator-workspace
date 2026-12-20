import assert from "node:assert/strict";

import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

// The official Playwright MCP tools build their inputs with the default
// "zod" import. The converter consumes the Zod v3 representation. This
// assertion catches an accidental Zod-major mismatch before Worker bundling.
const schema = zodToJsonSchema(z.object({ value: z.string() }));

assert.equal(
  schema.type,
  "object",
  "Preview MCP schemas must retain their root object type",
);
assert.equal(
  schema.properties?.value?.type,
  "string",
  "Preview MCP schemas must retain their property definitions",
);

console.log("Preview MCP schema dependencies are Zod v3 compatible.");
