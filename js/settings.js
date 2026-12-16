(function (root) {
  const STORAGE_KEY = "harakatVisible";
  const listeners = new Set();

  function parseStoredValue(value) {
    if (value === null || value === "true") return true;
    if (value === "false") return false;
    throw new Error(`Invalid ${STORAGE_KEY} value in localStorage.`);
  }

  function get() {
    return parseStoredValue(root.localStorage.getItem(STORAGE_KEY));
  }

  function apply(value) {
    root.document.documentElement.dataset.harakat = value ? "visible" : "hidden";
    listeners.forEach((listener) => listener(value));
  }

  function set(value) {
    if (typeof value !== "boolean") {
      throw new TypeError("harakatVisible must be a boolean.");
    }

    root.localStorage.setItem(STORAGE_KEY, String(value));
    apply(value);
    return value;
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("A settings listener must be a function.");
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function setHarakatDefault(value) {
    return set(value);
  }

  function updateToggle(button, visible) {
    button.setAttribute("aria-pressed", String(visible));
    const label = button.querySelector(".harakat-toggle__label");
    if (!label) {
      throw new Error("Harakat toggle is missing its label element.");
    }
    label.textContent = root.GameI18n.t(visible ? "hideHarakat" : "showHarakat");
    button.setAttribute("aria-label", label.textContent);
  }

  function initialize() {
    const visible = get();
    root.document.documentElement.dataset.harakat = visible ? "visible" : "hidden";

    root.document.querySelectorAll("[data-harakat-toggle]").forEach((button) => {
      updateToggle(button, visible);
      subscribe((nextValue) => updateToggle(button, nextValue));
      button.addEventListener("click", () => set(!get()));
    });
  }

  root.GameI18n.subscribe(() => {
    root.document.querySelectorAll("[data-harakat-toggle]").forEach((button) => {
      updateToggle(button, get());
    });
  });

  root.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      apply(parseStoredValue(event.newValue));
    }
  });

  root.HarakatSettings = Object.freeze({ get, set, subscribe, setHarakatDefault });
  root.getHarakatVisible = get;
  root.setHarakatVisible = set;
  root.subscribeHarakatVisible = subscribe;
  root.setHarakatDefault = setHarakatDefault;

  if (root.document.readyState === "loading") {
    root.document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})(window);
