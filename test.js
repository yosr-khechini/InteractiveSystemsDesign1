(function () {
  const wordGrid = document.getElementById("word-grid");
  const loadStatus = document.getElementById("load-status");
  const wordCount = document.getElementById("word-count");
  const validationResult = document.getElementById("validation-result");
  const segmentChecks = document.getElementById("segment-checks");
  const markTypesResult = document.getElementById("mark-types-result");
  const markTypesChecks = document.getElementById("mark-types-checks");
  const stackingTest = document.getElementById("stacking-test");
  const legendMount = document.getElementById("legend-mount");
  const imageStatus = document.getElementById("image-status");
  const missingImages = document.getElementById("missing-images");
  const unreadableImages = document.getElementById("unreadable-images");
  const uncheckedImages = document.getElementById("unchecked-images");
  const circlesToggle = document.getElementById("circles-toggle");
  const HARAKAT_PATTERN = /[\u064B-\u0652]/gu;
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
  const STACKING_WORDS = ["بَطَّة", "ذِئْب", "زَهْرَة", "سَمَكَة", "يَد"];

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function reconstructedWord(segments) {
    return segments.map(({ base, marks }) => base + marks.join("")).join("");
  }

  function renderCard(entry) {
    const circles = entry.segments
      .map((_, index) => `
        <span class="segment-circle" aria-label="المقطع ${index + 1}">
          ${ArabicShaping.getSegmentHtml(entry.word, index)}
        </span>
      `)
      .join("");

    return `
      <article class="word-card">
        <h2><span>${escapeHtml(entry.letter)}</span><small>${escapeHtml(entry.letterName)}</small></h2>
        <div class="arabic-word" lang="ar">${ArabicShaping.renderWord(entry.word)}</div>
        <p class="segment-label">حروف الكلمة</p>
        <div class="segment-circles" aria-label="حروف الكلمة في دوائر">
          ${circles}
        </div>
        <p class="segment-count">عدد المقاطع: ${entry.segments.length}</p>
        <div class="image-frame">
          <img
            class="word-image"
            data-src="${escapeHtml(entry.image)}"
            alt="${escapeHtml(entry.english)}"
            hidden
          />
          <span class="image-placeholder">
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <rect x="5" y="7" width="38" height="34" rx="4"></rect>
              <circle cx="17" cy="19" r="3"></circle>
              <path d="m8 36 11-11 7 7 6-6 8 10"></path>
            </svg>
            <span>لا توجد صورة</span>
          </span>
        </div>
      </article>
    `;
  }

  function checkData(words) {
    const checks = words.map((entry) => {
      const expected = ArabicShaping.getSegments(entry.word);
      const matchesParser = JSON.stringify(expected) === JSON.stringify(entry.segments);
      const reconstructs = reconstructedWord(entry.segments) === entry.word;
      const plainMatches = entry.word.replace(HARAKAT_PATTERN, "") === entry.wordPlain;
      const countValid = entry.segments.length >= 2 && entry.segments.length <= 4;
      const valid = matchesParser && reconstructs && plainMatches && countValid;

      return {
        id: entry.id,
        word: entry.word,
        count: entry.segments.length,
        valid,
      };
    });

    const idsAreOrdered = words.every((entry, index) => entry.id === index + 1);
    const countValid = words.length === 28;
    const allValid = checks.every((check) => check.valid);
    const passed = countValid && idsAreOrdered && allValid;

    wordCount.textContent = `عدد الكلمات: ${words.length} / 28`;
    wordCount.className = countValid ? "check-pass" : "check-fail";
    validationResult.textContent = `التحقق من البيانات وإعادة تركيب الكلمات: ${passed ? "ناجح" : "فشل"}`;
    validationResult.className = passed ? "check-pass" : "check-fail";
    segmentChecks.innerHTML = checks
      .map((check) => `
        <li class="${check.valid ? "check-pass" : "check-fail"}">
          ${escapeHtml(check.word)}: ${check.count} (${check.valid ? "صحيح" : "تحقق مطلوب"})
        </li>
      `)
      .join("");
  }

  function checkMarkContainer(container, expectedMarks) {
    const markSpans = [...container.querySelectorAll(".mark")];
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let unwrappedMarks = 0;
    let textNode;

    while ((textNode = walker.nextNode())) {
      if (textNode.parentElement.closest(".mark")) continue;
      unwrappedMarks += (textNode.textContent.match(HARAKAT_PATTERN) || []).length;
    }

    const wrappedMarksMatch = markSpans.length === expectedMarks.length &&
      markSpans.every((span, index) => {
        const info = MARK_TYPES.get(expectedMarks[index]);
        const markClasses = [...span.classList].filter((className) => className.startsWith("mark-"));
        return info &&
          markClasses.length === 1 &&
          markClasses[0] === `mark-${info.type}` &&
          span.textContent === expectedMarks[index] &&
          span.querySelector(".mark") === null;
      });

    return wrappedMarksMatch && unwrappedMarks === 0;
  }

  function checkMarkTypes(words) {
    const cards = [...wordGrid.querySelectorAll(".word-card")];
    const checks = words.map((entry, index) => {
      const expectedMarks = entry.segments.flatMap((segment) => segment.marks);
      const word = cards[index].querySelector(".arabic-word");
      const circles = cards[index].querySelector(".segment-circles");
      const wordValid = checkMarkContainer(word, expectedMarks);
      const circlesValid = checkMarkContainer(circles, expectedMarks);
      const types = [...new Set(expectedMarks.map((mark) => MARK_TYPES.get(mark)?.arabic))];

      return {
        word: entry.word,
        types,
        valid: wordValid && circlesValid,
      };
    });

    const passed = checks.every((check) => check.valid);
    markTypesResult.textContent =
      `كل علامة في الكلمة والدوائر داخل عنصر واحد من الفئة الصحيحة: ${passed ? "ناجح" : "فشل"}`;
    markTypesResult.className = passed ? "check-pass" : "check-fail";
    markTypesChecks.innerHTML = checks
      .map((check) => `
        <li class="${check.valid ? "check-pass" : "check-fail"}">
          ${escapeHtml(check.word)}: ${check.types.map(escapeHtml).join("، ") || "لا توجد حركات"}
          (${check.valid ? "مغلّفة مرة واحدة" : "خلل في التغليف"})
        </li>
      `)
      .join("");
  }

  function renderStackingTest(words) {
    const selectedWords = STACKING_WORDS.map((word) => {
      const entry = words.find((item) => item.word === word);
      if (!entry) {
        throw new Error(`Stacking test word not found: ${word}`);
      }

      return `
        <div class="stacking-case">
          <div class="stacking-word" lang="ar">${ArabicShaping.renderWord(entry.word)}</div>
          <small>${escapeHtml(entry.word)}</small>
        </div>
      `;
    });
    stackingTest.innerHTML = selectedWords.join("");
  }

  async function checkImages() {
    const imageElements = [...wordGrid.querySelectorAll(".word-image")];
    const missing = [];
    const unreadable = [];
    const unchecked = [];

    await Promise.all(imageElements.map(async (image) => {
      let response;
      try {
        response = await fetch(image.dataset.src, { method: "HEAD" });
      } catch (error) {
        console.error(`Could not check image ${image.dataset.src}:`, error);
        unchecked.push(image.dataset.src);
        return;
      }

      if (response.status === 404) {
        missing.push(image.dataset.src);
        return;
      }
      if (!response.ok) {
        unchecked.push(image.dataset.src);
        return;
      }

      const displayed = await new Promise((resolve) => {
        const placeholder = image.nextElementSibling;
        let settled = false;

        function finish(found) {
          if (settled) return;
          settled = true;
          if (found) {
            image.hidden = false;
            placeholder.hidden = true;
          }
          resolve(found);
        }

        image.addEventListener("load", () => finish(true), { once: true });
        image.addEventListener("error", () => finish(false), { once: true });
        image.src = image.dataset.src;

        if (image.complete) {
          finish(image.naturalWidth > 0);
        }
      });

      if (!displayed) {
        unreadable.push(image.dataset.src);
      }
    }));

    missing.sort();
    unreadable.sort();
    unchecked.sort();
    const ready = imageElements.length - missing.length - unreadable.length - unchecked.length;
    imageStatus.textContent =
      `صور جاهزة للعرض: ${ready}؛ ملفات مفقودة: ${missing.length}؛ ` +
      `ملفات موجودة تعذّر عرضها: ${unreadable.length}؛ تعذّر فحصها: ${unchecked.length}.`;
    imageStatus.className =
      missing.length || unreadable.length || unchecked.length ? "check-fail" : "check-pass";
    missingImages.innerHTML = missing
      .map((image) => `<li><code>${escapeHtml(image)}</code></li>`)
      .join("");
    unreadableImages.innerHTML = unreadable
      .map((image) => `<li><code>${escapeHtml(image)}</code></li>`)
      .join("");
    uncheckedImages.innerHTML = unchecked
      .map((image) => `<li><code>${escapeHtml(image)}</code></li>`)
      .join("");
  }

  async function loadWords() {
    try {
      const response = await fetch("data/words.json");
      if (!response.ok) {
        throw new Error(`Could not load data/words.json (${response.status}).`);
      }

      const words = await response.json();
      checkData(words);
      wordGrid.innerHTML = words.map(renderCard).join("");
      checkMarkTypes(words);
      renderStackingTest(words);
      loadStatus.textContent = "تم تحميل بيانات الكلمات.";
      await checkImages();
    } catch (error) {
      console.error("Word test page failed to load:", error);
      loadStatus.textContent = "تعذر تحميل بيانات الاختبار.";
      loadStatus.className = "check-fail";
      const message = document.createElement("p");
      message.className = "load-error";
      message.textContent =
        `${error.message} Open this page through a local HTTP server so the JSON file can load.`;
      wordGrid.replaceChildren(message);
      imageStatus.textContent = "لم يتم فحص الصور.";
    }
  }

  circlesToggle.addEventListener("click", () => {
    const joined = wordGrid.classList.toggle("circles-joined");
    circlesToggle.setAttribute("aria-pressed", String(joined));
    circlesToggle.textContent = joined ? "الدوائر: متصلة" : "الدوائر: منفصلة";
  });

  legendMount.append(HarakatLegend.createHarakatLegend());
  HarakatLegend.attachMarkHints(document.body);
  loadWords();
})();
