(function (root, factory) {
  const grader = factory(root);
  if (typeof module === "object" && module.exports) module.exports = grader;
  root.LocalGrader = grader;
  root.aiGrade = grader.aiGrade;
})(typeof globalThis === "undefined" ? this : globalThis, function (root) {
  const HARAKAT_PATTERN = /[\u064B-\u065F\u0670\u0640]/gu;

  function normalizeArabic(value) {
    return String(value || "")
      .normalize("NFKC")
      .replace(HARAKAT_PATTERN, "")
      .replace(/[أإآٱ]/gu, "ا")
      .replace(/ى/gu, "ي")
      .replace(/\s+/gu, " ")
      .trim();
  }

  function gradeLocally(expected, answer) {
    const accepted = Array.isArray(expected) ? expected : [expected];
    const normalizedAnswer = normalizeArabic(answer);
    const correct = accepted.some((item) => normalizeArabic(item) === normalizedAnswer);
    return {
      correct,
      feedback_ar: correct ? "أَحْسَنْتَ!" : "حَاوِلْ مَرَّةً أُخْرَى.",
      note_for_teacher: "تم استخدام مقارنة محلية بسيطة بعد تعذّر التصحيح بالذكاء الاصطناعي.",
      source: "fallback",
    };
  }

  function createRequestId() {
    if (root.crypto && typeof root.crypto.randomUUID === "function") {
      return root.crypto.randomUUID();
    }
    return `grade-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function watchProgress(requestId, onProgress) {
    const controller = new root.AbortController();
    const finished = (async () => {
      while (!controller.signal.aborted) {
        try {
          const response = await root.fetch(
            `/api/progress?id=${encodeURIComponent(requestId)}`,
            { cache: "no-store", signal: controller.signal },
          );
          const text = await response.text();
          const progress = text.trim() ? JSON.parse(text) : null;
          if (response.ok && progress && typeof progress.status === "string") {
            onProgress(progress);
          }
        } catch {
          if (controller.signal.aborted) return;
        }
        await new Promise((resolve) => root.setTimeout(resolve, 400));
      }
    })();
    return {
      async stop() {
        controller.abort();
        await finished;
      },
    };
  }

  async function aiGrade(payload, onProgress) {
    const requestId = createRequestId();
    const progressWatcher = typeof onProgress === "function"
      ? watchProgress(requestId, onProgress)
      : null;
    try {
      const response = await root.fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId }),
      });
      const text = await response.text();
      if (!text.trim()) throw new Error("empty response");
      let result;
      try {
        result = JSON.parse(text);
      } catch {
        throw new Error("invalid JSON response");
      }
      if (!response.ok) throw new Error("non-success response");
      if (
        !result ||
        typeof result.correct !== "boolean" ||
        typeof result.feedback_ar !== "string" ||
        typeof result.note_for_teacher !== "string"
      ) {
        throw new Error("invalid grade result");
      }
      return result;
    } catch {
      return {
        ...gradeLocally(payload.expected, payload.answer),
        source: "fallback",
        reason: "AI grading unavailable.",
        validation: { valid: false, errors: [] },
      };
    } finally {
      if (progressWatcher) await progressWatcher.stop();
    }
  }

  return { aiGrade, gradeLocally, normalizeArabic };
});
