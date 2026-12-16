"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { buildHarakatSyllables } = require("../js/song-player.js");

const PROJECT_ROOT = path.resolve(__dirname, "..");
const MODEL = "gemini-3.8-flash-tts";
const VOICE = "Sulafat";
const EDGE_VOICE = process.env.EDGE_TTS_VOICE || "ar-SA-HamedNeural";
const STYLE = "Say this Arabic text slowly and clearly, in a warm, friendly voice for toddlers. Pronounce every diacritic exactly as written.";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const WORDS_PATH = path.join(PROJECT_ROOT, "data", "words.json");
const STRINGS_PATH = path.join(PROJECT_ROOT, "js", "strings.js");
const LOG_PATH = path.join(__dirname, "audio-log.json");
const MIN_REQUEST_INTERVAL_MS = 1000;
const MAX_ATTEMPTS = 5;

let lastRequestStartedAt = 0;

function readEnvFile() {
  const envPath = path.join(PROJECT_ROOT, ".env");
  if (!fs.existsSync(envPath)) return;

  const contents = fs.readFileSync(envPath, "utf8").replace(/^\uFEFF/, "");
  contents.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;

    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) throw new Error(`Invalid .env syntax on line ${index + 1}.`);

    const [, name] = match;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      }
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }

    if (process.env[name] === undefined) process.env[name] = value;
  });
}

function parseArguments(argv) {
  const options = { force: false, dryRun: false, onlyId: null, provider: "gemini" };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--force") {
      options.force = true;
    } else if (argument === "--dry-run") {
      options.dryRun = true;
    } else if (argument === "--provider") {
      const value = argv[index + 1];
      if (!value || !["gemini", "edge"].includes(value)) {
        throw new Error('Usage: node tools/generate-audio.js [--provider gemini|edge] [--only <word-id>] [--force] [--dry-run]');
      }
      options.provider = value;
      index += 1;
    } else if (argument === "--only") {
      const value = argv[index + 1];
      if (!value || !/^\d+$/.test(value) || Number(value) < 1) {
        throw new Error('Usage: node tools/generate-audio.js [--provider gemini|edge] [--only <word-id>] [--force] [--dry-run]');
      }
      options.onlyId = Number(value);
      index += 1;
    } else {
      throw new Error(`Unknown option "${argument}".`);
    }
  }
  return options;
}

function readWords() {
  const words = JSON.parse(fs.readFileSync(WORDS_PATH, "utf8"));
  if (!Array.isArray(words) || words.length !== 28) {
    throw new Error("data/words.json must contain exactly 28 words.");
  }

  words.forEach((word) => {
    if (
      !Number.isInteger(word.id) ||
      typeof word.word !== "string" ||
      typeof word.letter !== "string" ||
      typeof word.letterName !== "string" ||
      typeof word.image !== "string"
    ) {
      throw new Error("Every word must have an id, word, letter, letterName, and image.");
    }
  });
  return words;
}

function readArabicUiStrings() {
  const source = fs.readFileSync(STRINGS_PATH, "utf8");
  const strings = [];
  const propertyPattern = /^\s*([A-Za-z_$][\w$]*)\s*:\s*("(?:\\.|[^"\\])*")\s*,?\s*$/gm;

  for (const match of source.matchAll(propertyPattern)) {
    const value = JSON.parse(match[2]);
    if (/\p{Script=Arabic}/u.test(value)) {
      strings.push({ key: match[1], text: value });
    }
  }
  if (strings.length === 0) throw new Error("No Arabic UI strings were found in js/strings.js.");
  return strings;
}

function outputPath(relativePath) {
  return path.join(PROJECT_ROOT, ...relativePath.split("/"));
}

function imageStem(imagePath) {
  const stem = path.basename(imagePath, path.extname(imagePath));
  if (!/^\d{2}-[a-z0-9-]+$/.test(stem)) {
    throw new Error(`Unexpected image filename stem "${stem}".`);
  }
  return stem;
}

function createTasks(words, options) {
  const extension = options.provider === "edge" ? ".mp3" : ".wav";
  const selectedWords = options.onlyId === null
    ? words
    : words.filter((word) => word.id === options.onlyId);
  if (selectedWords.length === 0) {
    throw new Error(`No word with id ${options.onlyId} exists in data/words.json.`);
  }

  const tasks = [];
  selectedWords.forEach((word) => {
    const stem = imageStem(word.image);
    tasks.push(
      {
        kind: "word",
        wordId: word.id,
        field: "audioWord",
        text: word.word,
        relativePath: `assets/audio/words/${stem}${extension}`,
      },
      {
        kind: "letter",
        wordId: word.id,
        field: "audioLetter",
        text: word.letterName,
        relativePath: `assets/audio/letters/${stem}${extension}`,
      },
      {
        kind: "sound",
        wordId: word.id,
        field: "audioSound",
        text: `${word.letter}\u064E`,
        relativePath: `assets/audio/sounds/${stem}${extension}`,
        reviewStatus: "needs native check",
      },
      {
        kind: "harakat",
        wordId: word.id,
        field: "audioHarakat",
        text: buildHarakatSyllables(word.letter).join(" "),
        relativePath: `assets/audio/harakat/${stem}${extension}`,
      },
    );
  });

  if (options.onlyId === null) {
    readArabicUiStrings().forEach(({ key, text }) => {
      tasks.push({
        kind: "ui",
        key,
        text,
        relativePath: `assets/audio/ui/${key}${extension}`,
      });
    });
  }
  return tasks;
}

function loadAudioLog() {
  if (!fs.existsSync(LOG_PATH)) return [];
  const entries = JSON.parse(fs.readFileSync(LOG_PATH, "utf8"));
  if (!Array.isArray(entries)) throw new Error("tools/audio-log.json must contain a JSON array.");
  return entries;
}

function appendAudioLog(entry) {
  const entries = loadAudioLog();
  entries.push(entry);
  fs.writeFileSync(LOG_PATH, `${JSON.stringify(entries, null, 2)}\n`, "utf8");
}

function safeMessage(message, apiKey) {
  const text = String(message || "Unknown error");
  return apiKey ? text.split(apiKey).join("[REDACTED]") : text;
}

async function waitForRequestSlot() {
  const remaining = MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestStartedAt);
  if (lastRequestStartedAt && remaining > 0) {
    await new Promise((resolve) => setTimeout(resolve, remaining));
  }
  lastRequestStartedAt = Date.now();
}

function logEntry(task, provider, apiKey, attempt, success, error) {
  const entry = {
    timestamp: new Date().toISOString(),
    provider: provider === "edge" ? "edge-tts" : "gemini",
    voice: provider === "edge" ? EDGE_VOICE : VOICE,
    text: task.text,
    outputFile: task.relativePath,
    kind: task.kind,
    attempt,
    success,
  };
  if (provider === "gemini") {
    entry.model = MODEL;
    entry.style = STYLE;
  }
  if (task.reviewStatus) entry.reviewStatus = task.reviewStatus;
  if (error) entry.error = safeMessage(error, apiKey);
  appendAudioLog(entry);
}

async function responseError(response, apiKey) {
  let detail = response.statusText || "Request failed";
  try {
    const body = await response.json();
    detail = body.error && body.error.message ? body.error.message : detail;
  } catch {
    // Keep the HTTP status when the server does not return JSON.
  }
  return safeMessage(`HTTP ${response.status}: ${detail}`, apiKey);
}

function extractWav(responseBody) {
  const inlineData = responseBody &&
    responseBody.candidates &&
    responseBody.candidates[0] &&
    responseBody.candidates[0].content &&
    responseBody.candidates[0].content.parts &&
    responseBody.candidates[0].content.parts.find((part) => part.inlineData || part.inline_data);
  const audioData = inlineData && (inlineData.inlineData || inlineData.inline_data);
  if (!audioData || typeof audioData.data !== "string") {
    throw new Error("Gemini returned no inline audio data.");
  }

  const mimeType = audioData.mimeType || audioData.mime_type || "";
  if (mimeType && !/^audio\/(?:wav|x-wav)(?:;|$)/i.test(mimeType)) {
    throw new Error(`Expected WAV audio, received "${mimeType}".`);
  }
  const buffer = Buffer.from(audioData.data, "base64");
  if (
    buffer.length < 44 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new Error("Gemini response is not a complete RIFF/WAVE file.");
  }
  return buffer;
}

async function requestAudio(task, apiKey) {
  const requestBody = {
    contents: [{
      role: "user",
      parts: [{
        text: task.text,
        speech_metadata: { style: STYLE },
      }],
    }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: { voice: VOICE },
      },
    },
  };

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    await waitForRequestSlot();
    let response;
    try {
      response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(60000),
      });
    } catch (error) {
      const message = safeMessage(error.message, apiKey);
      logEntry(task, "gemini", apiKey, attempt, false, message);
      throw new Error(`Gemini request failed for ${task.relativePath}: ${message}`);
    }

    if (!response.ok) {
      const message = await responseError(response, apiKey);
      logEntry(task, "gemini", apiKey, attempt, false, message);
      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < MAX_ATTEMPTS) {
        const delay = Math.min(30000, 1000 * (2 ** (attempt - 1)));
        console.warn(`${message}; retrying in ${delay}ms (${attempt}/${MAX_ATTEMPTS}).`);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      const keyHint = response.status === 401 || response.status === 403
        ? " Check that GEMINI_API_KEY is valid and enabled for the Gemini API."
        : "";
      throw new Error(`Gemini request failed for ${task.relativePath}: ${message}.${keyHint}`);
    }

    try {
      const audio = extractWav(await response.json());
      const absolutePath = outputPath(task.relativePath);
      fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
      fs.writeFileSync(absolutePath, audio);
      logEntry(task, "gemini", apiKey, attempt, true);
      return;
    } catch (error) {
      const message = safeMessage(error.message, apiKey);
      logEntry(task, "gemini", apiKey, attempt, false, message);
      throw new Error(`Could not save audio for ${task.relativePath}: ${message}`);
    }
  }
}

function executeEdgeTts(task, absolutePath) {
  const args = [
    "-m",
    "edge_tts",
    "--voice",
    EDGE_VOICE,
    "--text",
    task.text,
    "--write-media",
    absolutePath,
  ];

  return new Promise((resolve, reject) => {
    execFile("python", args, { shell: false, windowsHide: true }, (error, stdout, stderr) => {
      if (!error) {
        resolve();
        return;
      }
      const details = [stderr, stdout, error.message]
        .map((value) => String(value || "").trim())
        .filter(Boolean)
        .join("\n");
      reject(new Error(details || "edge-tts process failed."));
    });
  });
}

async function requestEdgeAudio(task) {
  await waitForRequestSlot();
  try {
    const absolutePath = outputPath(task.relativePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    await executeEdgeTts(task, absolutePath);
    if (!fs.existsSync(absolutePath) || fs.statSync(absolutePath).size === 0) {
      throw new Error("edge-tts completed without creating a non-empty audio file.");
    }
    logEntry(task, "edge", "", 1, true);
  } catch (error) {
    const message = safeMessage(error.message);
    logEntry(task, "edge", "", 1, false, message);
    throw new Error(`edge-tts failed for ${task.relativePath}: ${message}`);
  }
}

function setGeneratedPath(words, task) {
  if (!task.wordId || !task.field) return false;
  const word = words.find((entry) => entry.id === task.wordId);
  if (!word) throw new Error(`Could not find word ${task.wordId} while updating audio paths.`);
  if (word[task.field] === task.relativePath) return false;
  word[task.field] = task.relativePath;
  return true;
}

function writeWords(words) {
  fs.writeFileSync(WORDS_PATH, `${JSON.stringify(words, null, 2)}\n`, "utf8");
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.provider === "gemini") readEnvFile();
  const words = readWords();
  const tasks = createTasks(words, options);
  const pending = tasks.filter((task) => {
    const exists = fs.existsSync(outputPath(task.relativePath));
    return options.force || !exists;
  });

  if (options.dryRun) {
    tasks.forEach((task) => {
      const exists = fs.existsSync(outputPath(task.relativePath));
      const action = exists && !options.force ? "SKIP existing" : "WOULD GENERATE";
      console.log(`${action}: ${task.relativePath} <- ${task.text}`);
    });
    console.log(`Dry run: ${pending.length} audio call(s) would be made; no files or data were changed.`);
    return;
  }

  const apiKey = options.provider === "gemini" ? process.env.GEMINI_API_KEY : "";
  if (options.provider === "gemini" && (!apiKey || !apiKey.trim())) {
    throw new Error("GEMINI_API_KEY is missing. Set it in the environment or the local .env file.");
  }

  let wordsChanged = false;
  for (const [index, task] of tasks.entries()) {
    const absolutePath = outputPath(task.relativePath);
    if (fs.existsSync(absolutePath) && !options.force) {
      console.log(`SKIP existing: ${task.relativePath}`);
      wordsChanged = setGeneratedPath(words, task) || wordsChanged;
      continue;
    }

    console.log(`Generating ${index + 1}/${tasks.length}: ${task.relativePath}`);
    if (options.provider === "edge") {
      await requestEdgeAudio(task);
    } else {
      await requestAudio(task, apiKey);
    }
    wordsChanged = setGeneratedPath(words, task) || wordsChanged;
  }

  if (wordsChanged) writeWords(words);
  console.log(`Audio generation complete. ${tasks.length} item(s) checked; ${pending.length} file(s) generated.`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { createTasks, parseArguments };
