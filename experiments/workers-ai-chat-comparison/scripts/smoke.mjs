const baseUrl = process.env.AI_CHAT_COMPARISON_URL?.replace(/\/$/, "");
if (!baseUrl) {
  throw new Error("Set AI_CHAT_COMPARISON_URL to the isolated comparison Worker URL.");
}

const cases = ["newton", "fractions", "followup", "photosynthesis"];
for (const caseId of cases) {
  const response = await fetch(baseUrl + "/compare", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ caseId })
  });
  const body = await response.json();
  console.log(JSON.stringify(body, null, 2));
  if (!response.ok) {
    throw new Error(`Comparison failed for ${caseId}: HTTP ${response.status}`);
  }
  const failed = body.results?.filter(result => !result.ok) ?? [];
  if (failed.length) {
    throw new Error(`One or more strategies failed for ${caseId}: ${failed.map(x => x.strategy).join(", ")}`);
  }
}
