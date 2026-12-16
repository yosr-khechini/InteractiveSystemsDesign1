"use strict";

const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.join(__dirname, "..");
const ignoredDirectories = new Set([".git", "node_modules", "report"]);
const uiAssignments = /(?:\.textContent|\.innerText|\.innerHTML|\.placeholder|\.title|\.alt)\s*=|\.setAttribute\(\s*["'](?:aria-label|title|alt|placeholder)["']/;
const translatedMarker = /GameI18n\.t|teacherText\(|uiText\(|\bSTRINGS\.[A-Za-z_$][\w$]*|\bdata-i18n/;
const htmlTextElement = /<([a-z][\w-]*)\b([^>]*)>([^<]+)<\/\1\s*>/gi;

function listFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name)) return [];
      return listFiles(path.join(directory, entry.name));
    }
    return /\.(?:html|js)$/i.test(entry.name) ? [path.join(directory, entry.name)] : [];
  });
}

function report(file, line, text) {
  const candidate = text.trim().replace(/\s+/g, " ");
  if (!candidate || !/[A-Za-z\u00C0-\u024F\u0600-\u06FF]/u.test(candidate)) return;
  console.log(`${path.relative(projectRoot, file)}:${line}: ${candidate}`);
}

for (const file of listFiles(projectRoot)) {
  const source = fs.readFileSync(file, "utf8");
  if (file.endsWith(".html")) {
    let match;
    while ((match = htmlTextElement.exec(source))) {
      if (/data-i18n(?:-aria|-title|-alt|-placeholder)?\s*=/.test(match[2])) continue;
      const line = source.slice(0, match.index).split(/\r?\n/).length;
      report(file, line, match[3]);
    }
    continue;
  }

  source.split(/\r?\n/).forEach((line, index) => {
    if (!uiAssignments.test(line) || translatedMarker.test(line)) return;
    const literal = line.match(
      /(?:\.textContent|\.innerText|\.innerHTML|\.placeholder|\.title|\.alt)\s*=\s*["'`]([^"'`]+)["'`]|\.setAttribute\(\s*["'](?:aria-label|title|alt|placeholder)["']\s*,\s*["'`]([^"'`]+)["'`]/,
    );
    if (literal) report(file, index + 1, literal[1] || literal[2]);
  });
}
