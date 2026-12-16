(function (root, factory) {
  const api = factory(root);

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.ArabicShaping = api;
  root.getSegmentHtml = api.getSegmentHtml;
  root.renderWord = api.renderWord;
})(typeof globalThis === "undefined" ? this : globalThis, function (root) {
  const HARAKA_PATTERN = /^[\u064B-\u0652]$/u;
  const NON_JOINING_LETTERS = new Set([
    "ا", "أ", "إ", "آ", "د", "ذ", "ر", "ز", "و", "ؤ", "ء", "ة",
  ]);
  const ZERO_WIDTH_JOINER = "\u200D";
  const MARK_TYPES = new Map([
    ["\u064E", { type: "fatha", arabic: "فتحة" }],
    ["\u064F", { type: "damma", arabic: "ضمة" }],
    ["\u0650", { type: "kasra", arabic: "كسرة" }],
    ["\u0652", { type: "sukun", arabic: "سكون" }],
    ["\u0651", { type: "shadda", arabic: "شدة" }],
    ["\u064B", { type: "tanwin", arabic: "تنوين" }],
    ["\u064C", { type: "tanwin", arabic: "تنوين" }],
    ["\u064D", { type: "tanwin", arabic: "تنوين" }],
  ]);

  function getSegments(word) {
    if (typeof word !== "string" || word.length === 0) {
      throw new TypeError("Expected a non-empty Arabic word.");
    }

    const segments = [];

    for (const character of word) {
      if (HARAKA_PATTERN.test(character)) {
        const segment = segments[segments.length - 1];
        if (!segment) {
          throw new Error(`A haraka appears before any base letter in "${word}".`);
        }
        segment.marks.push(character);
      } else {
        segments.push({ base: character, marks: [] });
      }
    }

    if (segments.map(({ base, marks }) => base + marks.join("")).join("") !== word) {
      throw new Error(`Could not reconstruct "${word}" from its segments.`);
    }

    return segments;
  }

  function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  /*
   * A leading ZWJ requests a connection from the previous letter; a trailing
   * ZWJ after the marks requests one to the next letter. These joiners preserve
   * connected forms when letters are split into spans. Each mark is wrapped
   * separately only to identify its type; the base stays in the same inline
   * segment, and mark styles must not alter font metrics. Without the joiners,
   * isolated forms would not match the word a child is learning.
   */
  function getSegmentHtml(word, index, options) {
    const segments = getSegments(word);
    if (!Number.isInteger(index) || index < 0 || index >= segments.length) {
      throw new RangeError(`Segment index ${index} is outside "${word}".`);
    }

    const segment = segments[index];
    const connectsToPrevious =
      index > 0 && !NON_JOINING_LETTERS.has(segments[index - 1].base);
    const connectsToNext =
      index < segments.length - 1 && !NON_JOINING_LETTERS.has(segment.base);
    const joinerBefore = connectsToPrevious ? ZERO_WIDTH_JOINER : "";
    const joinerAfter = connectsToNext ? ZERO_WIDTH_JOINER : "";
    const interactiveMarks = !options || options.interactiveMarks !== false;
    const marks = segment.marks
      .map((mark) => {
        const markType = MARK_TYPES.get(mark);
        if (!markType) {
          throw new Error(`Unsupported Arabic mark U+${mark.codePointAt(0).toString(16)}.`);
        }

        const label = root.GameI18n
          ? root.GameI18n.t(markType.type)
          : markType.arabic;
        const name = escapeHtml(label);
        const interactionAttributes = interactiveMarks
          ? ` role="button" tabindex="0" data-i18n-aria="${markType.type}" aria-label="${name}"`
          : "";
        return `<span class="mark-hit-target"${interactionAttributes} data-mark-key="${markType.type}"><span class="mark mark-${markType.type}" aria-hidden="true">${escapeHtml(mark)}</span></span>`;
      })
      .join("");

    return `<span class="arabic-segment" dir="rtl">${joinerBefore}${escapeHtml(segment.base)}${marks}${joinerAfter}</span>`;
  }

  function renderWord(word) {
    return getSegments(word)
      .map((_, index) => getSegmentHtml(word, index))
      .join("");
  }

  return { getSegments, getSegmentHtml, renderWord };
});
