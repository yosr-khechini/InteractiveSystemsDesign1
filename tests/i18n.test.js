"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function readLocale(language) {
  const window = {};
  const source = fs.readFileSync(
    path.join(root, "js", "i18n", `${language}.js`),
    "utf8",
  );
  vm.runInNewContext(source, { window });
  return window.GameLocales[language];
}

const locales = {
  ar: readLocale("ar"),
  pt: readLocale("pt"),
  en: readLocale("en"),
};

const originalArabicStrings = {
  word: "الكلمة",
  analysis: "التحليل",
  synthesis: "تركيبها",
  next: "التالي",
  back: "رجوع",
  listen: "استمع",
  again: "مرة أخرى",
  nextWord: "الكلمة التالية",
  great: "أحسنت!",
  tryAgain: "حاول مرة أخرى",
  placeLetter: "ضع الحرف في مكانه",
  tapCircle: "اضغط على كل دائرة",
  lookAtWord: "انظر إلى الكلمة",
  builtWord: "لقد بنيت الكلمة",
  muteLabel: "TODO: label sound button",
  unmuteLabel: "TODO: label sound button when muted",
  legendLabel: "TODO: label harakat legend button",
  legendShow: "TODO: show harakat legend",
  legendHide: "TODO: hide harakat legend",
};

function placeholders(value) {
  return [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

test("each locale has the same keys and every translation is non-empty", () => {
  const keys = Object.keys(locales.ar).sort();
  for (const language of ["pt", "en"]) {
    assert.deepEqual(Object.keys(locales[language]).sort(), keys, `${language} keys`);
  }
  for (const [language, dictionary] of Object.entries(locales)) {
    for (const [key, value] of Object.entries(dictionary)) {
      assert.equal(typeof value, "string", `${language}.${key} must be a string`);
      assert.ok(value.trim(), `${language}.${key} must not be empty`);
    }
  }
});

test("placeholder names match for every key in all three locales", () => {
  for (const key of Object.keys(locales.ar)) {
    const expected = placeholders(locales.ar[key]);
    assert.deepEqual(placeholders(locales.pt[key]), expected, `pt.${key}`);
    assert.deepEqual(placeholders(locales.en[key]), expected, `en.${key}`);
  }
});

test("legacy Arabic strings remain byte-for-byte unchanged", () => {
  for (const [key, original] of Object.entries(originalArabicStrings)) {
    assert.equal(locales.ar[key], original, `Arabic value for ${key} changed`);
  }
});

test("Portuguese meanings cover the same 28 words as the learning data", () => {
  const words = JSON.parse(fs.readFileSync(path.join(root, "data", "words.json"), "utf8"));
  const meanings = JSON.parse(fs.readFileSync(path.join(root, "data", "meanings.json"), "utf8"));
  assert.equal(meanings.length, 28);
  assert.deepEqual(meanings.map(({ id }) => id), words.map(({ id }) => id));
  assert.deepEqual(meanings.map(({ english }) => english), words.map(({ english }) => english));
  assert.ok(meanings.every(({ portuguese }) => typeof portuguese === "string" && portuguese.trim()));
});
