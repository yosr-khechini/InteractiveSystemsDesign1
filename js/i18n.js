(function (root) {
  const LANGUAGES = ["ar", "pt", "en"];
  const listeners = new Set();
  let language;
  let explicitMeaning = root.localStorage.getItem("showMeaning");
  let meaningVisible = explicitMeaning === null
    ? false
    : explicitMeaning === "true";

  function getBrowserLanguage() {
    const browserLanguages = root.navigator.languages;
    const preferred = (root.navigator.language ||
      (browserLanguages && browserLanguages[0]) ||
      "").toLowerCase();
    if (preferred.startsWith("pt")) return "pt";
    if (preferred.startsWith("en")) return "en";
    return "ar";
  }

  function translate(selectedLanguage, key, params) {
    const dictionary = root.GameLocales[selectedLanguage];
    if (!Object.prototype.hasOwnProperty.call(dictionary, key)) {
      throw new RangeError(`Unknown translation key "${key}" for "${language}".`);
    }
    return dictionary[key].replace(/\{(\w+)\}/g, (placeholder, name) =>
      params && Object.prototype.hasOwnProperty.call(params, name)
        ? String(params[name])
        : placeholder,
    );
  }

  function t(key, params) {
    return translate(language, key, params);
  }

  function translateElement(element, key) {
    const teacherPortuguese = language === "ar" && element.closest("#teacher");
    let params = {};
    if (element.dataset.i18nParams) {
      params = JSON.parse(element.dataset.i18nParams);
    }
    return translate(teacherPortuguese ? "pt" : language, key, params);
  }

  function applyStaticTranslations() {
    root.document.querySelectorAll("[data-i18n]").forEach((element) => {
      element.textContent = translateElement(element, element.dataset.i18n);
    });
    root.document.querySelectorAll("[data-i18n-aria]").forEach((element) => {
      element.setAttribute("aria-label", translateElement(element, element.dataset.i18nAria));
    });
    root.document.querySelectorAll("[data-i18n-title]").forEach((element) => {
      element.setAttribute("title", translateElement(element, element.dataset.i18nTitle));
    });
    root.document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
      element.setAttribute("placeholder", translateElement(element, element.dataset.i18nPlaceholder));
    });
    root.document.querySelectorAll("[data-i18n-alt]").forEach((element) => {
      element.setAttribute("alt", translateElement(element, element.dataset.i18nAlt));
    });
    root.document.querySelectorAll("[data-i18n-content]").forEach((element) => {
      element.setAttribute("content", translateElement(element, element.dataset.i18nContent));
    });
  }

  function applyLanguage() {
    const html = root.document.documentElement;
    html.lang = language;
    html.dir = language === "ar" ? "rtl" : "ltr";
    if (explicitMeaning === null) meaningVisible = language !== "ar";
    root.document.querySelectorAll("[data-language]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.language === language));
    });
    root.document.querySelectorAll("[data-meaning-toggle]").forEach((input) => {
      input.checked = meaningVisible;
    });
    applyStaticTranslations();
    listeners.forEach((callback) => callback(language));
  }

  function setLanguage(nextLanguage) {
    if (!LANGUAGES.includes(nextLanguage)) {
      throw new RangeError(`Unsupported UI language "${nextLanguage}".`);
    }
    language = nextLanguage;
    root.localStorage.setItem("uiLang", language);
    applyLanguage();
    const liveRegion = root.document.querySelector("[data-language-announcement]");
    if (liveRegion) {
      const announcementKey = {
        ar: "languageArabicAnnouncement",
        pt: "languagePortugueseAnnouncement",
        en: "languageEnglishAnnouncement",
      }[language];
      liveRegion.textContent = t("languageChanged", { language: t(announcementKey) });
    }
    return language;
  }

  function setMeaningVisible(value) {
    if (typeof value !== "boolean") {
      throw new TypeError("Show meaning setting must be a boolean.");
    }
    meaningVisible = value;
    explicitMeaning = String(value);
    root.localStorage.setItem("showMeaning", explicitMeaning);
    root.document.querySelectorAll("[data-meaning-toggle]").forEach((input) => {
      input.checked = value;
    });
    listeners.forEach((callback) => callback(language));
  }

  function subscribe(callback) {
    if (typeof callback !== "function") {
      throw new TypeError("A language subscriber must be a function.");
    }
    listeners.add(callback);
    return () => listeners.delete(callback);
  }

  function getLanguage() {
    return language;
  }

  function isMeaningVisible() {
    return meaningVisible;
  }

  function initialize() {
    const savedLanguage = root.localStorage.getItem("uiLang");
    language = LANGUAGES.includes(savedLanguage) ? savedLanguage : getBrowserLanguage();
    applyLanguage();
    root.document.querySelectorAll("[data-language]").forEach((button) => {
      button.addEventListener("click", () => setLanguage(button.dataset.language));
    });
    root.document.querySelectorAll("[data-meaning-toggle]").forEach((input) => {
      input.addEventListener("change", () => setMeaningVisible(input.checked));
    });
  }

  root.GameI18n = Object.freeze({
    t,
    setLanguage,
    getLanguage,
    subscribe,
    isMeaningVisible,
    setMeaningVisible,
  });

  const legacyStrings = {};
  Object.keys(root.GameLocales.ar).forEach((key) => {
    Object.defineProperty(legacyStrings, key, {
      enumerable: true,
      get: () => t(key),
    });
  });
  legacyStrings.audio = Object.freeze({});
  root.GameStrings = legacyStrings;

  if (root.document.readyState === "loading") {
    root.document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})(window);
