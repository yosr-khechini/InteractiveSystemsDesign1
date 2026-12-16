(function (root) {
  const keys = [
    "word",
    "analysis",
    "synthesis",
    "next",
    "back",
    "listen",
    "again",
    "nextWord",
    "great",
    "tryAgain",
    "placeLetter",
    "tapCircle",
    "lookAtWord",
    "builtWord",
    "muteLabel",
    "unmuteLabel",
    "legendLabel",
    "legendShow",
    "legendHide",
  ];
  const strings = { audio: Object.freeze({}) };
  keys.forEach((key) => {
    Object.defineProperty(strings, key, {
      enumerable: true,
      get: () => root.GameI18n.t(key),
    });
  });
  root.GameStrings = Object.freeze(strings);
})(window);
