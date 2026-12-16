(function (root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.CaterpillarGameState = api;
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  const STEP = Object.freeze({
    WORD: "word",
    ANALYSIS: "analysis",
    SYNTHESIS: "synthesis",
  });

  function shuffleIndices(length, random) {
    const indices = Array.from({ length }, (_, index) => index);
    for (let index = indices.length - 1; index > 0; index -= 1) {
      const sample = Math.max(0, Math.min(0.999999999, random()));
      const swapIndex = Math.floor(sample * (index + 1));
      [indices[index], indices[swapIndex]] = [indices[swapIndex], indices[index]];
    }

    if (length >= 3 && indices.every((value, index) => value === index)) {
      indices.push(indices.shift());
    }
    return indices;
  }

  function createState(word, random) {
    if (!word || !Array.isArray(word.segments) || word.segments.length < 2 || word.segments.length > 4) {
      throw new TypeError("A game word must contain 2 to 4 segments.");
    }

    const order = shuffleIndices(word.segments.length, random || Math.random);
    return {
      word,
      step: STEP.WORD,
      analysisFilled: Array(word.segments.length).fill(false),
      tiles: order.map((segmentIndex) => ({ id: segmentIndex, segmentIndex })),
      tileOrder: order,
      slots: Array(word.segments.length).fill(null),
      attempts: {},
      selectedTileId: null,
      complete: false,
    };
  }

  function enterAnalysis(state) {
    if (state.step !== STEP.WORD) return state;
    return { ...state, step: STEP.ANALYSIS };
  }

  function isAnalysisComplete(state) {
    return state.analysisFilled.every(Boolean);
  }

  function getSegmentText(segment) {
    if (!segment || typeof segment.base !== "string" || !Array.isArray(segment.marks)) {
      throw new TypeError("A word segment must contain a base letter and marks.");
    }
    return `${segment.base}${segment.marks.join("")}`;
  }

  function advanceAnalysis(state, requestedSlot) {
    if (state.step !== STEP.ANALYSIS) {
      return { state, filledSlot: null, complete: false };
    }

    const slot = Number.isInteger(requestedSlot)
      ? requestedSlot
      : state.analysisFilled.findIndex((filled) => !filled);
    if (slot < 0 || slot >= state.analysisFilled.length || state.analysisFilled[slot]) {
      return { state, filledSlot: null, complete: isAnalysisComplete(state) };
    }

    const analysisFilled = [...state.analysisFilled];
    analysisFilled[slot] = true;
    const nextState = { ...state, analysisFilled };
    return {
      state: nextState,
      filledSlot: slot,
      complete: isAnalysisComplete(nextState),
    };
  }

  function enterSynthesis(state) {
    if (state.step !== STEP.ANALYSIS || !isAnalysisComplete(state)) return state;
    return { ...state, step: STEP.SYNTHESIS };
  }

  function selectTile(state, tileId) {
    if (state.step !== STEP.SYNTHESIS || state.slots.includes(tileId)) return state;
    if (!state.tiles.some((tile) => tile.id === tileId)) return state;
    return {
      ...state,
      selectedTileId: state.selectedTileId === tileId ? null : tileId,
    };
  }

  function segmentsMatch(first, second) {
    return first.base === second.base &&
      first.marks.length === second.marks.length &&
      first.marks.every((mark, index) => mark === second.marks[index]);
  }

  function placeTile(state, tileId, slot) {
    const tile = state.tiles.find((item) => item.id === tileId);
    if (
      state.step !== STEP.SYNTHESIS ||
      !tile ||
      state.slots.includes(tileId) ||
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= state.slots.length ||
      state.slots[slot] !== null
    ) {
      return { state, kind: "ignored", hintSlot: null, completedNow: false };
    }

    if (segmentsMatch(state.word.segments[tile.segmentIndex], state.word.segments[slot])) {
      const slots = [...state.slots];
      slots[slot] = tileId;
      const complete = slots.every((value) => value !== null);
      return {
        state: { ...state, slots, selectedTileId: null, complete },
        kind: "correct",
        hintSlot: null,
        completedNow: complete && !state.complete,
      };
    }

    const attempts = { ...state.attempts, [tileId]: (state.attempts[tileId] || 0) + 1 };
    const hintSlot = attempts[tileId] >= 2
      ? state.word.segments.findIndex((segment, index) =>
        state.slots[index] === null && segmentsMatch(state.word.segments[tile.segmentIndex], segment))
      : -1;

    return {
      state: { ...state, attempts, selectedTileId: null },
      kind: "retry",
      hintSlot: hintSlot < 0 ? null : hintSlot,
      completedNow: false,
    };
  }

  return {
    STEP,
    createState,
    enterAnalysis,
    isAnalysisComplete,
    getSegmentText,
    advanceAnalysis,
    enterSynthesis,
    selectTile,
    placeTile,
  };
});
