import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const site = new URL("../site/", import.meta.url);
const [html, app, css] = await Promise.all([
  readFile(new URL("index.html", site), "utf8"),
  readFile(new URL("app.js", site), "utf8"),
  readFile(new URL("styles.css", site), "utf8")
]);

test("workspace pages do not repeat the old identity banner or initial loading message", () => {
  assert.doesNotMatch(html, /YOUR WORKSPACE|Private to your identity/);
  assert.match(html, /id="data-status"[^>]*hidden/);
});

test("collection and idea breadcrumbs identify each resource type", () => {
  assert.match(app, /crumb-type/);
  assert.match(app, /type:"COLLECTION"/);
  assert.match(app, /type:"IDEA"/);
});

test("collection and idea cards share resource action patterns and ideas can be deleted in-place", () => {
  assert.match(app, /function resourceActions\(items\)/);
  assert.match(app, /function ideaCard\(idea\)[\s\S]*?data-action="delete-idea"/);
  assert.match(app, /function collectionCard\(collection\)[\s\S]*?data-action="delete-collection"/);
  assert.match(app, /class="resource-card-actions"/);
});

test("planting and editing use the same idea composer and the idea editor cannot move collections", () => {
  assert.match(app, /function ideaComposer\(/);
  assert.match(app, /ideaComposer\(\{\}\)/);
  assert.match(app, /ideaComposer\(\{ editing: true, idea \}\)/);
  assert.doesNotMatch(app, /move-collection|name="collectionId"/);
  assert.match(app, /body: JSON\.stringify\(\{ title: String\(values\.get\("title"\)[\s\S]*?note: String\(values\.get\("note"\)/);
});

test("destructive actions use the accessible in-app confirmation dialog", () => {
  assert.match(html, /id="confirm-dialog"/);
  assert.match(app, /async function deleteCollection[\s\S]*?await confirmAction/);
  assert.match(app, /async function deleteIdea[\s\S]*?await confirmAction/);
  assert.doesNotMatch(app, /\bconfirm\s*\(/);
});

test("shared cards, editor fields, breadcrumbs and loading feedback use readable typography", () => {
  assert.match(css, /\.resource-card-actions/);
  assert.match(css, /\.idea-composer/);
  assert.match(css, /\.breadcrumbs\{[^}]*font-size:\.9rem/);
  assert.match(css, /\.loading-dots\{[^}]*font-weight:600/);
});
