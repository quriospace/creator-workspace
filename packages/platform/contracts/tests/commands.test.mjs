import assert from "node:assert/strict";
import test from "node:test";
import { runPlatformCommand } from "../src/index.mjs";
test("platform command runner enables command shims on Windows only", () => { const calls = []; const runner = (...args) => { calls.push(args); return { status: 0 }; }; runPlatformCommand("npm", ["run", "build"], {}, runner, "win32"); runPlatformCommand("npm", ["run", "build"], {}, runner, "linux"); assert.equal(calls[0][2].shell, true); assert.equal(calls[1][2].shell, false); });
