import { lstatSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const forbiddenNames = new Set([
  ".git", ".hg", ".svn", "node_modules", ".wrangler", ".dev.vars",
  ".npmrc", ".netrc", ".env", ".env.local", ".env.production",
  "credentials", "credentials.json", "secrets", "secrets.json",
  "token.json", "id_rsa", "id_ed25519", "id_ecdsa", "id_dsa"
]);
const credentialName = /(?:^|[._-])(?:credentials?|secrets?)(?:[._-]|$)/i;
const forbiddenExtensions = /\.(?:pem|key|p12|pfx|keystore|jks)$/i;
const secretPatterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /(?:CLOUDFLARE_API_TOKEN|TURNSTILE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL|GITHUB_TOKEN|NPM_TOKEN|CLIENT_SECRET|ACCESS_TOKEN)\s*[:=]\s*["']?[^"'\s]{16,}/i
];
const textExtensions = new Set([".js", ".mjs", ".cjs", ".json", ".jsonc", ".html", ".css", ".svg", ".map", ".txt", ".xml", ".webmanifest", ".csv", ".md"]);
const binaryExtensions = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".wasm", ".avif", ".pdf", ".mp4", ".webm", ".mp3", ".ogg"]);

export function validateArtifactTree(root) {
  const absolute = path.resolve(root);
  const rootStat = lstatSync(absolute);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error("Artifact root must be a real directory.");
  const files = [];
  function visit(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      const stat = lstatSync(file);
      const name = entry.name.toLowerCase();
      if (stat.isSymbolicLink()) throw new Error("Artifact contains a symlink: " + file);
      if (forbiddenNames.has(name) || credentialName.test(name) || name.startsWith(".env.") || forbiddenExtensions.test(name)) {
        throw new Error("Artifact contains a forbidden file or directory: " + file);
      }
      if (stat.isDirectory()) visit(file);
      else if (stat.isFile()) {
        const extension = path.extname(name);
        if (!textExtensions.has(extension) && !binaryExtensions.has(extension) && name !== ".nojekyll") {
          throw new Error("Artifact contains an unsupported file type: " + file);
        }
        if (textExtensions.has(extension) && stat.size <= 5 * 1024 * 1024) {
          const content = readFileSync(file, "utf8");
          if (secretPatterns.some(pattern => pattern.test(content))) throw new Error("Artifact contains credential material: " + file);
        }
        files.push(file);
      } else throw new Error("Artifact contains an unsupported filesystem entry: " + file);
    }
  }
  visit(absolute);
  return files;
}
