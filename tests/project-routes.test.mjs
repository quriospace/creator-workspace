import assert from "node:assert/strict";
import test from "node:test";
import { assertUniqueProjectRoutes, normalizeProjectRoute } from "../scripts/project-routes.mjs";

test("normalizes root and trailing-slash routes", () => {
  assert.equal(normalizeProjectRoute("/"), "/");
  assert.equal(normalizeProjectRoute("/Home/"), "/home");
  assert.equal(normalizeProjectRoute("/projects/idea-garden/"), "/projects/idea-garden");
});

test("rejects duplicate normalized routes", () => {
  assert.throws(() => assertUniqueProjectRoutes([
    { id: "one", route: "/projects/demo" },
    { id: "two", route: "/projects/demo/" }
  ]), /same normalized route/);
  assert.throws(() => assertUniqueProjectRoutes([
    { id: "home", route: "/" },
    { id: "another", route: "/" }
  ]), /same normalized route/);
});

test("rejects malformed routes", () => {
  for (const route of ["", "//", "/a//b", "/a/../b", "/a?x=1", "/a#b"]) {
    assert.throws(() => normalizeProjectRoute(route));
  }
});
