"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  buildHarakatSyllables,
  createSequencer,
  getAlphabetClipQueue,
  getHarakatClipQueue,
} = require("../js/song-player.js");

test("song sequencer preserves order and clamps previous/next at the ends", () => {
  const sequencer = createSequencer(["أ", "ب", "ت"]);

  assert.equal(sequencer.current(), "أ");
  assert.equal(sequencer.previous(), "أ");
  assert.equal(sequencer.next(), "ب");
  assert.equal(sequencer.next(), "ت");
  assert.equal(sequencer.next(), "ت");
  assert.equal(sequencer.at(20), "ت");
  assert.equal(sequencer.at(-2), "أ");
});

test("alphabet queue keeps letter-name before word so missing files can fall back to speech", () => {
  assert.deepEqual(getAlphabetClipQueue({
    audioLetter: "assets/audio/letters/a.wav",
    audioWord: "assets/audio/words/a.mp3",
  }), [
    { kind: "letter", path: "assets/audio/letters/a.wav" },
    { kind: "word", path: "assets/audio/words/a.mp3" },
  ]);
  assert.deepEqual(getAlphabetClipQueue({
    audioLetter: null,
    audioWord: "assets/audio/words/a.wav",
  }), [
    { kind: "letter", path: null },
    { kind: "word", path: "assets/audio/words/a.wav" },
  ]);
  assert.deepEqual(getAlphabetClipQueue({
    audioLetter: null,
    audioWord: null,
  }), [
    { kind: "letter", path: null },
    { kind: "word", path: null },
  ]);
  assert.deepEqual(getHarakatClipQueue({ audioHarakat: null }), [
    { kind: "harakat", path: null },
  ]);
});

test("harakat syllables are generated in the required order, including alif forms", () => {
  assert.deepEqual(buildHarakatSyllables("ب"), [
    "بَ", "بُ", "بِ", "بَا", "بُو", "بِي",
  ]);
  assert.deepEqual(buildHarakatSyllables("أ"), [
    "أَ", "أُ", "إِ", "أَا", "أُو", "إِي",
  ]);
  assert.deepEqual(buildHarakatSyllables("و"), [
    "وَ", "وُ", "وِ", "وَا", "وُو", "وِي",
  ]);
});
