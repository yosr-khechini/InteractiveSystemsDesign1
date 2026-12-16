(function (root) {
  const MARKS = [
    { codePoint: "\u064E", type: "fatha" },
    { codePoint: "\u064F", type: "damma" },
    { codePoint: "\u0650", type: "kasra" },
    { codePoint: "\u0652", type: "sukun" },
    { codePoint: "\u0651", type: "shadda" },
    { codePoint: "\u064B", type: "tanwin" },
  ];
  let nextLegendId = 0;

  function createHarakatLegend(options) {
    const settings = options || {};
    const showLabel = () => settings.showLabel || root.GameI18n.t("legendShow");
    const hideLabel = () => settings.hideLabel || root.GameI18n.t("legendHide");
    const section = root.document.createElement("section");
    const button = root.document.createElement("button");
    const list = root.document.createElement("ul");
    const content = root.document.createElement("div");
    const contentId = `harakat-legend-content-${nextLegendId++}`;

    section.className = "harakat-legend";
    section.setAttribute("aria-label", settings.ariaLabel || root.GameI18n.t("legendSection"));
    button.className = "harakat-legend__toggle";
    button.type = "button";
    button.setAttribute("aria-expanded", String(!settings.collapsed));
    button.setAttribute("aria-controls", contentId);
    button.textContent = settings.collapsed ? showLabel() : hideLabel();
    button.setAttribute("aria-label", button.textContent);
    content.className = "harakat-legend__content";
    content.id = contentId;
    content.hidden = Boolean(settings.collapsed);
    list.className = "harakat-legend__list";

    MARKS.forEach((mark) => {
      const item = root.document.createElement("li");
      const sample = root.document.createElement("span");
      const names = root.document.createElement("span");
      const arabicName = root.document.createElement("span");

      item.className = "harakat-legend__item";
      sample.className = "harakat-legend__sample";
      sample.lang = "ar";
      sample.dir = "rtl";
      sample.innerHTML = root.ArabicShaping.getSegmentHtml(`ب${mark.codePoint}`, 0);
      names.className = "harakat-legend__names";
      names.append(arabicName);
      arabicName.textContent = root.GameI18n.t(mark.type);
      arabicName.dataset.markTranslation = mark.type;
      item.append(sample, names);
      list.append(item);
    });

    content.append(list);
    section.append(button, content);
    button.addEventListener("click", () => {
      const expanded = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", String(expanded));
      content.hidden = !expanded;
      button.textContent = expanded ? hideLabel() : showLabel();
      button.setAttribute("aria-label", button.textContent);
    });
    root.GameI18n.subscribe(() => {
      section.setAttribute("aria-label", settings.ariaLabel || root.GameI18n.t("legendSection"));
      section.querySelectorAll("[data-mark-translation]").forEach((name) => {
        name.textContent = root.GameI18n.t(name.dataset.markTranslation);
      });
      section.querySelectorAll(".harakat-legend__names").forEach((names) => {
        names.dir = root.GameI18n.getLanguage() === "ar" ? "rtl" : "ltr";
        names.lang = root.GameI18n.getLanguage();
      });
      const expanded = button.getAttribute("aria-expanded") === "true";
      button.textContent = expanded ? hideLabel() : showLabel();
      button.setAttribute("aria-label", button.textContent);
    });

    return section;
  }

  function attachMarkHints(container) {
    const tooltip = root.document.createElement("div");
    let hideTimer;

    tooltip.className = "mark-tooltip";
    tooltip.setAttribute("role", "status");
    tooltip.setAttribute("aria-live", "polite");
    tooltip.hidden = true;
    container.append(tooltip);

    function showHint(target) {
      const markKey = target.getAttribute("data-mark-key");
      if (!markKey) return;

      root.clearTimeout(hideTimer);
      tooltip.textContent = root.GameI18n.t(markKey);
      tooltip.hidden = false;
      hideTimer = root.setTimeout(() => {
        tooltip.hidden = true;
      }, 2000);
    }

    function onClick(event) {
      const target = event.target.closest(".mark-hit-target");
      if (target && container.contains(target)) {
        showHint(target);
      }
    }

    function onKeydown(event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target.closest(".mark-hit-target");
      if (target && container.contains(target)) {
        event.preventDefault();
        showHint(target);
      }
    }

    container.addEventListener("click", onClick);
    container.addEventListener("keydown", onKeydown);

    return () => {
      root.clearTimeout(hideTimer);
      container.removeEventListener("click", onClick);
      container.removeEventListener("keydown", onKeydown);
      tooltip.remove();
    };
  }

  const api = { createHarakatLegend, attachMarkHints };
  root.HarakatLegend = api;
  root.createHarakatLegend = createHarakatLegend;
  root.attachMarkHints = attachMarkHints;
})(window);
