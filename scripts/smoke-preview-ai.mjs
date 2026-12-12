import assert from "node:assert/strict";

const baseUrl = requiredUrl("AI_ENDPOINT");
const cases = [
  {
    name: "fractions",
    input: "How do fractions work?",
    expected: /\b(?:fraction|numerator|denominator|part)\b/i,
  },
  {
    name: "Newton's third law",
    input: "What is Newton's third law?",
    expected: /\b(?:force|reaction|opposite)\b/i,
  },
];

for (const entry of cases) {
  const response = await fetch(new URL("/api/capabilities/ai/generate", baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ task: "tutor", input: entry.input, level: "middle" }),
  });
  const payload = await response.json().catch(() => ({}));
  assert.equal(
    response.status,
    200,
    entry.name + ": expected a successful AI response, received " + response.status + " (" + (payload.error || "no error detail") + ")",
  );

  const answer = typeof payload.response === "string" ? payload.response.trim() : "";
  assert.ok(answer.length >= 30, entry.name + ": response was unexpectedly short");
  assert.match(answer, entry.expected, entry.name + ": response was not relevant to the prompt");
  assert.ok(!answer.includes("|"), entry.name + ": pipe-delimited output leaked into the response");
  assert.ok(
    !/[\x60]{3}|(?:^|\n)\s*(?:#|import\s|from\s+\S+\s+import|(?:const|let|var|def|class)\s|print\s*\()/m.test(answer),
    entry.name + ": unrequested programming output leaked into the response",
  );

  const seenSentences = new Set();
  for (const sentence of answer.split(/(?<=[.!?])\s+/)) {
    const identity = normalize(sentence);
    if (identity.length < 40) continue;
    assert.ok(!seenSentences.has(identity), entry.name + ": repeated sentence leaked into the response");
    seenSentences.add(identity);
  }

  const seenLines = new Set();
  for (const line of answer.split(/\n+/)) {
    const identity = normalize(line);
    if (identity.length < 40) continue;
    assert.ok(!seenLines.has(identity), entry.name + ": repeated line leaked into the response");
    seenLines.add(identity);
  }

  console.log(entry.name + ": live AI response passed normalization checks (" + answer.length + " characters)");
}

function normalize(value) {
  return value.toLocaleLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N}\s]/gu, "").trim();
}

function requiredUrl(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + " must be set");
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error(name + " must use HTTPS");
  return url;
}
