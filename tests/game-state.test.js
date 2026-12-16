const assert = require("node:assert/strict");
const test = require("node:test");
const GameState = require("../js/game-state.js");

function makeWord(segments) {
  return { word: "word", segments };
}

test("analysis fills each slot without mutating earlier state", () => {
  const state = GameState.createState(makeWord([
    { base: "ب", marks: [] },
    { base: "ت", marks: [] },
    { base: "ا", marks: [] },
  ]), () => 0.999999);
  const analysis = GameState.enterAnalysis(state);
  const first = GameState.advanceAnalysis(analysis);
  const second = GameState.advanceAnalysis(first.state);
  const third = GameState.advanceAnalysis(second.state);

  assert.equal(analysis.analysisFilled.every(Boolean), false);
  assert.deepEqual([first.filledSlot, second.filledSlot, third.filledSlot], [0, 1, 2]);
  assert.equal(third.complete, true);
  assert.equal(GameState.enterSynthesis(third.state).step, GameState.STEP.SYNTHESIS);
  assert.notDeepEqual(state.tileOrder, [0, 1, 2]);
});

test("segment pronunciation preserves its exact marks and their order", () => {
  assert.equal(GameState.getSegmentText({ base: "س", marks: ["َ"] }), "سَ");
  assert.equal(GameState.getSegmentText({ base: "ط", marks: ["َ", "ّ"] }), "طَّ");
});

test("a second wrong placement returns the matching slot as a hint", () => {
  let state = GameState.createState(makeWord([
    { base: "ب", marks: [] },
    { base: "ت", marks: [] },
    { base: "م", marks: [] },
  ]), () => 0);
  state = GameState.enterAnalysis(state);
  for (let index = 0; index < 3; index += 1) {
    state = GameState.advanceAnalysis(state).state;
  }
  state = GameState.enterSynthesis(state);

  const firstTry = GameState.placeTile(state, 0, 1);
  const secondTry = GameState.placeTile(firstTry.state, 0, 2);

  assert.equal(firstTry.kind, "retry");
  assert.equal(secondTry.kind, "retry");
  assert.equal(secondTry.hintSlot, 0);
  assert.equal(state.attempts[0], undefined);
});

test("matching duplicate segments can fill interchangeable slots", () => {
  const duplicate = { base: "ب", marks: ["َ"] };
  let state = GameState.createState(makeWord([
    duplicate,
    { base: "م", marks: [] },
    { ...duplicate },
  ]), () => 0.5);
  state = GameState.enterAnalysis(state);
  for (let index = 0; index < 3; index += 1) {
    state = GameState.advanceAnalysis(state).state;
  }
  state = GameState.enterSynthesis(state);

  const result = GameState.placeTile(state, 0, 2);
  assert.equal(result.kind, "correct");
  assert.equal(result.state.slots[2], 0);
});
