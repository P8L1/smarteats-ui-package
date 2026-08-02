import { readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const expectedFiles = [
  "src/smarteats-ui.css",
  "src/smarteats-ui.js",
  "dist/smarteats-ui.min.css",
  "dist/smarteats-ui.min.js",
];
const forbiddenPatterns = [
  /C:\\Users\\/i,
  /E:\\IT PAT 2026/i,
  /(?:api[_-]?key|access[_-]?token|private[_-]?key)\s*[:=]/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

for (const file of expectedFiles) {
  const path = resolve(root, file);
  const content = await readFile(path, "utf8");
  if (!content.trim()) throw new Error(`${file} is empty.`);
  for (const pattern of forbiddenPatterns) {
    if (pattern.test(content)) {
      throw new Error(`${relative(root, path)} contains forbidden content.`);
    }
  }
}

const sourceJs = await readFile(resolve(root, "src/smarteats-ui.js"), "utf8");
if (/smartEatsTailwind|@tailwindcss/.test(sourceJs)) {
  throw new Error("The production JavaScript still depends on Tailwind Browser.");
}
if (!/DOMContentLoaded/.test(sourceJs) || !/chrome\.webview\.postMessage/.test(sourceJs)) {
  throw new Error("The startup or Delphi bridge contract is missing.");
}

console.log("SmartEats UI package validation passed.");
