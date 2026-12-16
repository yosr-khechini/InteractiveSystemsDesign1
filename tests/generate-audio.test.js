"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { createTasks, parseArguments } = require("../tools/generate-audio.js");
const { buildHarakatSyllables } = require("../js/song-player.js");

const words = JSON.parse(fs.readFileSync(
  path.join(__dirname, "..", "data", "words.json"),
  "utf8",
));

test("audio generation keeps Gemini as default and preserves exact source strings", () => {
  const options = parseArguments(["--only", "1"]);
  const tasks = createTasks(words, options);

  assert.equal(options.provider, "gemini");
  assert.deepEqual(tasks.slice(0, 3).map((task) => task.text), [
    words[0].word,
    words[0].letterName,
    `${words[0].letter}\u064E`,
  ]);
  assert.equal(tasks[3].kind, "harakat");
  assert.equal(tasks[3].text, "أَ أُ إِ أَا أُو إِي");
  assert.ok(tasks.every((task) => task.relativePath.endsWith(".wav")));
});

test("Edge provider produces MP3 task paths including UI strings", () => {
  const options = parseArguments(["--provider", "edge"]);
  const tasks = createTasks([words[0]], options);

  assert.equal(options.provider, "edge");
  assert.ok(tasks.length > 3);
  assert.ok(tasks.every((task) => task.relativePath.endsWith(".mp3")));
  assert.deepEqual(tasks.slice(0, 3).map((task) => task.text), [
    words[0].word,
    words[0].letterName,
    `${words[0].letter}\u064E`,
  ]);
  assert.equal(tasks[3].relativePath, "assets/audio/harakat/01-alif-asad.mp3");
});

test("every word has an empty harakat audio path until generated", () => {
  assert.ok(words.every((word) => word.audioHarakat === null));
  assert.deepEqual(buildHarakatSyllables("و"), [
    "وَ", "وُ", "وِ", "وَا", "وُو", "وِي",
  ]);
});

test("audio generation rejects unsupported provider names", () => {
  assert.throws(
    () => parseArguments(["--provider", "unknown"]),
    /gemini\|edge/,
  );
});
