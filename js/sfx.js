(function (root) {
  const STORAGE_KEY = "soundMuted";
  const listeners = new Set();
  let audioContext;

  function isMuted() {
    const saved = root.localStorage.getItem(STORAGE_KEY);
    if (saved === null || saved === "false") return false;
    if (saved === "true") return true;
    throw new Error(`Invalid ${STORAGE_KEY} value in localStorage.`);
  }

  function updateButtons(muted) {
    root.document.querySelectorAll("[data-mute-toggle]").forEach((button) => {
      button.setAttribute("aria-pressed", String(muted));
      button.setAttribute(
        "aria-label",
        muted ? root.GameStrings.unmuteLabel : root.GameStrings.muteLabel,
      );
      const icon = button.querySelector(".mute-toggle__icon");
      if (!icon) throw new Error("Mute button is missing its icon.");
      icon.textContent = muted ? "🔇" : "🔊";
    });
  }

  function setMuted(muted) {
    if (typeof muted !== "boolean") {
      throw new TypeError("Muted state must be a boolean.");
    }
    root.localStorage.setItem(STORAGE_KEY, String(muted));
    updateButtons(muted);
    listeners.forEach((listener) => listener(muted));
    return muted;
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("A mute listener must be a function.");
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function initialize() {
    updateButtons(isMuted());
    root.document.querySelectorAll("[data-mute-toggle]").forEach((button) => {
      button.addEventListener("click", () => setMuted(!isMuted()));
    });
  }

  root.GameI18n.subscribe(() => updateButtons(isMuted()));

  function getAudioContext() {
    const AudioContext = root.AudioContext || root.webkitAudioContext;
    if (!AudioContext) return null;
    if (!audioContext) {
      try {
        audioContext = new AudioContext();
      } catch (error) {
        console.error("Could not create sound effects audio context:", error);
        return null;
      }
    }
    if (audioContext.state === "suspended") {
      const resume = audioContext.resume();
      if (resume && typeof resume.catch === "function") {
        resume.catch((error) => console.error("Could not resume sound effects:", error));
      }
    }
    return audioContext;
  }

  function playNotes(notes, duration, waveform) {
    if (isMuted()) return;
    const context = getAudioContext();
    if (!context) return;

    const start = context.currentTime;
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const noteStart = start + index * duration * 0.72;
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, noteStart);
      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(0.08, noteStart + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(noteStart);
      oscillator.stop(noteStart + duration + 0.02);
    });
  }

  function unlock() {
    if (isMuted()) return false;
    return Boolean(getAudioContext());
  }

  function initializeWhenReady() {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", initialize, { once: true });
    } else {
      initialize();
    }
  }

  root.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      const muted = event.newValue === "true";
      if (event.newValue !== "true" && event.newValue !== "false" && event.newValue !== null) {
        throw new Error(`Invalid ${STORAGE_KEY} value in localStorage.`);
      }
      updateButtons(muted);
      listeners.forEach((listener) => listener(muted));
    }
  });

  root.GameSfx = Object.freeze({
    isMuted,
    setMuted,
    subscribe,
    unlock,
    happy: () => playNotes([659, 784], 0.14, "sine"),
    gentleRetry: () => playNotes([330], 0.16, "sine"),
    celebrate: () => playNotes([523, 659, 784], 0.16, "triangle"),
  });

  initializeWhenReady();
})(window);
