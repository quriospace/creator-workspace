const stopWords = new Set([
  "about", "after", "again", "also", "because", "build", "could", "first", "for", "from",
  "have", "into", "just", "local", "more", "most", "that", "their", "there",
  "these", "they", "this", "those", "through", "want", "what", "when",
  "where", "which", "with", "would", "your"
]);

export async function createCapability() {
  return Object.freeze({
    id: "idea-tags",
    version: "1.0.0",
    services: Object.freeze({
      async "ideas.suggestTags"({ title = "", note = "" } = {}) {
        const words = (title + " " + note).toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || [];
        const counts = new Map();
        for (const word of words) {
          if (!stopWords.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
        }
        return [...counts.entries()]
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, 4)
          .map(([word]) => word);
      }
    })
  });
}
