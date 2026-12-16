"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = __dirname;
const MODELS = Object.freeze([
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
]);
const MODEL = MODELS[0];
const MAX_QUESTIONS_PER_RESOURCE = 2;
const MAX_RETRIES = 3;
const MAX_ATTEMPTS_PER_MODEL = MAX_RETRIES + 1;
const RETRY_DELAYS_MS = [2000, 4000, 8000];
const REQUEST_TIMEOUT_MS = 20_000;
const REQUEST_BUDGET_MS = 42_000;
const RETRYABLE_STATUS_CODES = new Set([429, 500, 503]);
const LOG_PATH = path.join(ROOT, "tools", "ai-calls-log.json");
const FALLBACK_PATH = path.join(ROOT, "data", "fallback-resources.json");
const MAX_BODY_BYTES = 64 * 1024;
const TYPES = new Set(["multiple_choice", "fill_blank", "matching", "open_answer"]);
const MULTIPLE_CHOICE_KINDS = new Set(["first_letter", "which_word"]);
const HARAKAT_PATTERN = /[\u064B-\u065F\u0670]/gu;
const AI_PROGRESS = new Map();

// System prompt required for resource generation:
// "You help teachers create Arabic early-literacy resources for children aged 3-4. Reply with ONLY valid JSON. All Arabic must have full diacritics. Use only simple, concrete, child-friendly words. No religious content."
const GENERATE_SYSTEM_PROMPT =
  "You help teachers create Arabic early-literacy resources for children aged 3-4. Reply with ONLY valid JSON. All Arabic must have full diacritics. Use only simple, concrete, child-friendly words. No religious content. For multiple_choice, use literacy only: kind is first_letter or which_word; never letter_count, trivia, sounds, adjectives, verbs, or abstract words. Target words are 2-4 Arabic letters, fully diacritized, and the theme noun or a close concrete theme word. Use familiar common nouns a 3-4-year-old knows. first_letter asks ما الحرف الأول في كلمة X؟ and offers single Arabic letters. which_word asks أين كلمة X؟ and offers concrete words from the same theme. At most two questions. Examples: {\"kind\":\"first_letter\",\"word\":\"أَسَدٌ\",\"prompt_ar\":\"مَا الحَرْفُ الأَوَّلُ فِي كَلِمَةِ أَسَدٍ؟\",\"options\":[\"أَ\",\"بَ\",\"تَ\"],\"correctIndex\":0}; {\"kind\":\"which_word\",\"word\":\"بَطَّةٌ\",\"prompt_ar\":\"أَيْنَ كَلِمَةُ بَطَّةٌ؟\",\"options\":[\"بَطَّةٌ\",\"قِطَّةٌ\",\"حِصَانٌ\"],\"correctIndex\":0}.";

// Grade prompt template required by the task:
// "Question: ... Expected: ... Child's answer (typed by the teacher): ... Reply with ONLY JSON {correct: boolean, feedback_ar: short encouraging sentence with diacritics, note_for_teacher}. Accept spelling variants and answers without diacritics. Be kind."
const GRADE_SYSTEM_PROMPT =
  "Reply with ONLY valid JSON. Be kind. Accept spelling variants and answers without diacritics.";

function readEnvFile() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;

  fs.readFileSync(envPath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) return;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  });
}

try {
  readEnvFile();
} catch (error) {
  console.error("Could not read the .env file:", String(error.message || error));
}

function hasArabic(value) {
  return typeof value === "string" && /\p{Script=Arabic}/u.test(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function stripArabicMarks(value) {
  return String(value || "")
    .normalize("NFKC")
    .replace(HARAKAT_PATTERN, "")
    .replace(/[\u0640\u200C\u200D]/gu, "");
}

function arabicBaseLetters(value) {
  return [...stripArabicMarks(value)].filter((character) =>
    /\p{Script=Arabic}/u.test(character) && /\p{L}/u.test(character),
  );
}

function normalizeArabicText(value) {
  return stripArabicMarks(value)
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/[^\p{Script=Arabic}]/gu, "");
}

function hasArabicDiacritics(value) {
  return hasArabic(value) && /[\u064B-\u065F\u0670]/u.test(value);
}

function validateMultipleChoiceQuestion(question, optionsCount, excludedWords) {
  const errors = [];
  const corrections = [];
  if (!question || typeof question !== "object" || Array.isArray(question)) {
    return { valid: false, errors: ["o item não tem um formato válido."], corrections };
  }

  if (!MULTIPLE_CHOICE_KINDS.has(question.kind)) {
    errors.push("o tipo de questão não é permitido; use first_letter ou which_word.");
  }
  const word = typeof question.word === "string" ? question.word : "";
  const wordLetters = arabicBaseLetters(word);
  if (!hasArabicDiacritics(word) || wordLetters.length < 2 || wordLetters.length > 4) {
    errors.push("a palavra-alvo precisa de 2 a 4 letras árabes e diacríticos.");
  }
  const prompt = typeof question.prompt_ar === "string" ? question.prompt_ar : "";
  if (!hasArabicDiacritics(prompt)) {
    errors.push("o enunciado árabe precisa de diacríticos.");
  }
  const normalizedPrompt = normalizeArabicText(prompt);
  const normalizedWord = normalizeArabicText(word);
  if (question.kind === "first_letter") {
    const prefix = normalizeArabicText("ما الحرف الأول في كلمة");
    if (!normalizedPrompt.startsWith(prefix) || !normalizedPrompt.includes(normalizedWord)) {
      errors.push("o enunciado não corresponde ao tipo first_letter.");
    }
  } else if (question.kind === "which_word") {
    const prefix = normalizeArabicText("أين كلمة");
    if (!normalizedPrompt.startsWith(prefix) || !normalizedPrompt.includes(normalizedWord)) {
      errors.push("o enunciado não corresponde ao tipo which_word.");
    }
  }

  if (!Array.isArray(question.options) || question.options.length !== optionsCount) {
    errors.push(`o item precisa de exatamente ${optionsCount} opções.`);
  } else {
    const normalizedOptions = question.options.map(normalizeArabicText);
    if (new Set(normalizedOptions).size !== normalizedOptions.length) {
      errors.push("há opções duplicadas.");
    }
    question.options.forEach((option, index) => {
      const optionLetters = arabicBaseLetters(option);
      if (!hasArabicDiacritics(option)) {
        errors.push(`a opção ${index + 1} não tem diacríticos.`);
      }
      if (question.kind === "first_letter" && optionLetters.length !== 1) {
        errors.push(`a opção ${index + 1} não é uma única letra árabe.`);
      }
      if (question.kind === "which_word" &&
        (optionLetters.length < 2 || optionLetters.length > 4)) {
        errors.push(`a palavra da opção ${index + 1} não tem 2 a 4 letras.`);
      }
    });
  }

  if (excludedWords.some((excluded) =>
    normalizeArabicText(excluded) === normalizedWord && normalizedWord,
  )) {
    errors.push("a palavra-alvo repete uma questão já aceite.");
  }

  let correctedQuestion = question;
  if (Array.isArray(question.options) && normalizedWord && wordLetters.length > 0) {
    const expectedAnswer = question.kind === "first_letter"
      ? normalizeArabicText(wordLetters[0])
      : question.kind === "which_word"
        ? normalizedWord
        : "";
    if (expectedAnswer) {
      const matchingOptions = question.options
        .map((option, index) => ({ index, value: normalizeArabicText(option) }))
        .filter((option) => option.value === expectedAnswer);
      if (matchingOptions.length !== 1) {
        errors.push("não existe uma única opção correta correspondente à palavra-alvo.");
      } else if (question.correctIndex !== matchingOptions[0].index) {
        correctedQuestion = { ...question, correctIndex: matchingOptions[0].index };
        corrections.push("o índice da resposta foi corrigido pela verificação local.");
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    corrections,
    question: correctedQuestion,
  };
}

function verifyMultipleChoiceResource(resource, optionsCount, excludedWords, questionLimit) {
  const errors = [];
  const corrections = [];
  const validQuestions = [];
  let rejectedCount = 0;
  const maxQuestions = Math.min(
    MAX_QUESTIONS_PER_RESOURCE,
    Math.max(1, Number(questionLimit) || MAX_QUESTIONS_PER_RESOURCE),
  );
  if (!hasArabicDiacritics(resource.explanation_ar)) {
    errors.push("o texto de explicação foi rejeitado: precisa de árabe com diacríticos.");
  }
  const questions = Array.isArray(resource.questions) ? resource.questions : [];
  if (questions.length === 0) errors.push("nenhuma questão foi gerada; será feita uma nova tentativa.");

  questions.forEach((question, index) => {
    if (index >= maxQuestions) {
      rejectedCount += 1;
      errors.push(`questão ${index + 1} rejeitada: o limite deste pedido é ${maxQuestions}.`);
      return;
    }
    const checked = validateMultipleChoiceQuestion(question, optionsCount, excludedWords || []);
    if (!checked.valid) {
      rejectedCount += 1;
      errors.push(`questão ${index + 1} rejeitada: ${checked.errors.join(" ")}`);
      return;
    }
    validQuestions.push({ ...checked.question, verifiedByCode: true });
    checked.corrections.forEach((correction) => {
      corrections.push(`questão ${index + 1}: ${correction}`);
    });
  });
  return {
    validQuestions,
    errors,
    corrections,
    rejectedCount,
    needsRegeneration: rejectedCount > 0 || !hasArabicDiacritics(resource.explanation_ar) ||
      questions.length === 0,
  };
}

function validateResource(value, expected) {
  const errors = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { valid: false, errors: ["Resource must be a JSON object."] };
  }
  if (value.theme !== expected.theme) errors.push("theme must match the requested theme.");
  if (value.type !== expected.type) errors.push("type must match the requested type.");

  if (expected.type === "multiple_choice") {
    if (!hasArabicDiacritics(value.explanation_ar)) errors.push("explanation_ar must contain Arabic and diacritics.");
    if (!Array.isArray(value.questions) || value.questions.length === 0) {
      errors.push("questions must be a non-empty array.");
    } else if (value.questions.length > MAX_QUESTIONS_PER_RESOURCE) {
      errors.push(`questions must contain at most ${MAX_QUESTIONS_PER_RESOURCE} items.`);
    } else {
      const verification = verifyMultipleChoiceResource(value, expected.optionsCount, []);
      errors.push(...verification.errors);
    }
  } else if (expected.type === "fill_blank") {
    if (!hasArabic(value.word)) errors.push("word must contain Arabic.");
    if (
      !Array.isArray(value.letters) ||
      value.letters.length < 2 ||
      value.letters.some((letter) => !hasArabic(letter))
    ) {
      errors.push("letters must be an array of Arabic letters.");
    }
    if (
      !Number.isInteger(value.missingIndex) ||
      !Array.isArray(value.letters) ||
      value.missingIndex < 0 ||
      value.missingIndex >= value.letters.length
    ) {
      errors.push("missingIndex must identify a letter.");
    }
    if (!Array.isArray(value.distractors) || value.distractors.length === 0 ||
      value.distractors.some((letter) => !hasArabic(letter))) {
      errors.push("distractors must be a non-empty array of Arabic letters.");
    }
  } else if (expected.type === "matching") {
    if (!Array.isArray(value.pairs) || value.pairs.length < 3 || value.pairs.length > 4) {
      errors.push("matching requires 3-4 pairs.");
    } else {
      value.pairs.forEach((pair, index) => {
        if (!pair || !hasArabic(pair.word_ar) || !isNonEmptyString(pair.concept)) {
          errors.push(`pairs[${index}] must contain an Arabic word_ar and a non-empty concept.`);
        }
      });
    }
  } else if (expected.type === "open_answer") {
    if (!hasArabic(value.prompt_ar)) errors.push("prompt_ar must contain Arabic.");
    if (
      !Array.isArray(value.acceptedExamples) ||
      value.acceptedExamples.length === 0 ||
      value.acceptedExamples.some((example) => !hasArabic(example))
    ) {
      errors.push("acceptedExamples must be a non-empty array of Arabic words.");
    }
  }

  return { valid: errors.length === 0, errors };
}

function validateResourceStructure(value, expected) {
  if (expected.type !== "multiple_choice") return validateResource(value, expected);
  const errors = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { valid: false, errors: ["Resource must be a JSON object."] };
  }
  if (value.theme !== expected.theme) errors.push("theme must match the requested theme.");
  if (value.type !== expected.type) errors.push("type must match the requested type.");
  if (!Array.isArray(value.questions)) errors.push("questions must be an array.");
  return { valid: errors.length === 0, errors };
}

function validateGrade(value) {
  const errors = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { valid: false, errors: ["Grade result must be a JSON object."] };
  }
  if (typeof value.correct !== "boolean") errors.push("correct must be a boolean.");
  if (!hasArabic(value.feedback_ar)) errors.push("feedback_ar must contain Arabic.");
  if (!isNonEmptyString(value.note_for_teacher)) errors.push("note_for_teacher must be a non-empty string.");
  return { valid: errors.length === 0, errors };
}

function stripCodeFences(value) {
  return value.trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

function buildResourcePrompt(theme, type, optionsCount, generationOptions) {
  const settings = generationOptions || {};
  const questionCount = Math.min(
    MAX_QUESTIONS_PER_RESOURCE,
    Math.max(1, Number(settings.questionCount) || MAX_QUESTIONS_PER_RESOURCE),
  );
  const excludedWords = Array.isArray(settings.excludeWords)
    ? settings.excludeWords.filter(isNonEmptyString).slice(0, MAX_QUESTIONS_PER_RESOURCE)
    : [];
  const schemas = {
    multiple_choice:
      `Return {"theme":string,"type":"multiple_choice","explanation_ar":string,"questions":[{"kind":"first_letter|which_word","word":string,"prompt_ar":string,"options":[exactly ${optionsCount} Arabic strings],"correctIndex":integer}]}; at most ${MAX_QUESTIONS_PER_RESOURCE} questions.`,
    fill_blank:
      'Return {"theme":string,"type":"fill_blank","word":string,"letters":[Arabic letter strings],"missingIndex":integer,"distractors":[Arabic letter strings]}.',
    matching:
      'Return {"theme":string,"type":"matching","pairs":[{"word_ar":string,"concept":Arabic string}]}, with 3-4 pairs.',
    open_answer:
      'Return {"theme":string,"type":"open_answer","prompt_ar":string,"acceptedExamples":[Arabic word strings]}.',
  };
  const regeneration = type === "multiple_choice" && settings.regenerate
    ? ` Generate at most ${questionCount} replacement question(s)${settings.questionKind ? ` of kind ${settings.questionKind}` : ""}; avoid: ${excludedWords.join(", ")}.`
    : "";
  return `Theme: ${theme}; type: ${type}; options: ${optionsCount}. ${schemas[type]} Include exact theme/type. JSON only.${regeneration}`;
}

function buildGradePrompt({ question, expected, answer }) {
  return `Question: ${question}\nExpected: ${JSON.stringify(expected)}\nChild's answer (typed by the teacher): ${answer}\nReply with ONLY JSON {correct: boolean, feedback_ar: short encouraging sentence with diacritics, note_for_teacher}. Accept spelling variants and answers without diacritics. Be kind.`;
}

function isTimeoutError(error) {
  return error && (
    error.name === "TimeoutError" ||
    error.name === "AbortError" ||
    /timeout|timed out|aborted/i.test(String(error.message || error))
  );
}

function updateAiProgress(requestId, progress) {
  if (!requestId) return;
  const now = Date.now();
  for (const [id, value] of AI_PROGRESS) {
    if (now - value.updatedAt > 60_000) AI_PROGRESS.delete(id);
  }
  AI_PROGRESS.set(requestId, { ...progress, updatedAt: now });
}

function waitForRetry(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function callGeminiAttempt(model, systemPrompt, prompt, timeoutMs, fetchImpl) {
  const startedAt = Date.now();
  const apiKey = process.env.GEMINI_API_KEY;
  const attemptRecord = {
    model,
    status: apiKey ? "error" : "missing_key",
    durationMs: 0,
    timeoutMs,
    validJson: false,
    rawOutput: "",
  };
  if (!apiKey) {
    throw Object.assign(new Error("GEMINI_API_KEY is missing from .env."), {
      attemptRecord,
      stopFallback: true,
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: 1400 },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = isTimeoutError(error);
    const safeMessage = redactSecret(error && (error.message || error));
    attemptRecord.status = timedOut ? "timeout" : "network_error";
    attemptRecord.rawOutput = safeMessage;
    attemptRecord.durationMs = Date.now() - startedAt;
    throw Object.assign(new Error(
      timedOut ? `Gemini request timed out: ${safeMessage}` : `Gemini request failed: ${safeMessage}`,
    ), {
      isTimeout: timedOut,
      rawOutput: safeMessage,
      attemptRecord,
    });
  }

  attemptRecord.status = response.status;
  let responseText;
  try {
    responseText = await response.text();
  } catch (error) {
    const timedOut = isTimeoutError(error);
    const safeMessage = redactSecret(error && (error.message || error));
    attemptRecord.status = timedOut ? "timeout" : response.status;
    attemptRecord.rawOutput = safeMessage;
    attemptRecord.durationMs = Date.now() - startedAt;
    throw Object.assign(new Error(
      timedOut ? `Gemini response timed out: ${safeMessage}` : `Gemini response read failed: ${safeMessage}`,
    ), {
      isTimeout: timedOut,
      statusCode: timedOut ? undefined : response.status,
      rawOutput: safeMessage,
      attemptRecord,
    });
  }
  attemptRecord.rawOutput = responseText;
  if (!response.ok) {
    let detail = response.statusText || "Gemini request failed.";
    try {
      const body = JSON.parse(responseText);
      detail = body.error && body.error.message ? body.error.message : detail;
    } catch {
      detail = responseText || detail;
    }
    attemptRecord.durationMs = Date.now() - startedAt;
    throw Object.assign(
      new Error(`Gemini HTTP ${response.status}: ${redactSecret(detail)}`),
      { statusCode: response.status, rawOutput: responseText, attemptRecord },
    );
  }

  let modelBody;
  try {
    modelBody = JSON.parse(responseText);
  } catch {
    attemptRecord.durationMs = Date.now() - startedAt;
    throw Object.assign(new Error("Gemini returned a malformed API response."), {
      statusCode: response.status,
      rawOutput: responseText,
      attemptRecord,
    });
  }
  const rawOutput = modelBody.candidates &&
    modelBody.candidates[0] &&
    modelBody.candidates[0].content &&
    modelBody.candidates[0].content.parts
    ? modelBody.candidates[0].content.parts
      .map((part) => typeof part.text === "string" ? part.text : "")
      .join("")
    : "";
  attemptRecord.rawOutput = rawOutput || responseText;
  if (!rawOutput) {
    attemptRecord.durationMs = Date.now() - startedAt;
    throw Object.assign(new Error("Gemini returned no text output."), {
      statusCode: response.status,
      rawOutput: responseText,
      attemptRecord,
    });
  }

  try {
    const value = JSON.parse(stripCodeFences(rawOutput));
    attemptRecord.validJson = true;
    attemptRecord.durationMs = Date.now() - startedAt;
    return { value, rawOutput, attemptRecord };
  } catch {
    attemptRecord.durationMs = Date.now() - startedAt;
    throw Object.assign(new Error("Gemini output was not valid JSON."), {
      statusCode: response.status,
      rawOutput,
      attemptRecord,
    });
  }
}

async function callGemini(systemPrompt, prompt, options) {
  const settings = options || {};
  const exactPrompt = `SYSTEM:\n${systemPrompt}\n\nUSER:\n${prompt}`;
  const validate = settings.validate || (() => ({ valid: true, errors: [] }));
  const fetchImpl = settings.fetchImpl || fetch;
  const sleepImpl = settings.sleepImpl || waitForRetry;
  const randomImpl = settings.randomImpl || Math.random;
  const deadline = Date.now() + (settings.budgetMs || REQUEST_BUDGET_MS);
  const attempts = [];
  let totalAttempt = 0;
  let lastError = null;

  for (const model of MODELS) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_MODEL; attempt += 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 100) break;
      totalAttempt += 1;
      const timeoutMs = Math.max(1, Math.min(REQUEST_TIMEOUT_MS, remaining - 100));
      updateAiProgress(settings.requestId, {
        model,
        attempt: totalAttempt,
        status: "requesting",
      });

      try {
        const result = await callGeminiAttempt(
          model,
          systemPrompt,
          prompt,
          timeoutMs,
          fetchImpl,
        );
        const record = result.attemptRecord;
        record.attempt = attempt;
        record.totalAttempt = totalAttempt;
        const validation = validate(result.value);
        if (!validation.valid) {
          record.validationErrors = validation.errors;
          attempts.push(record);
          lastError = Object.assign(new Error("Gemini output failed validation."), {
            statusCode: record.status,
            rawOutput: result.rawOutput,
            validationErrors: validation.errors,
          });
          break;
        }
        attempts.push(record);
        const finalOutcome = { source: "ai", model, attempt, totalAttempt };
        updateAiProgress(settings.requestId, { ...finalOutcome, status: "complete" });
        return {
          ...result,
          exactPrompt,
          attempts,
          finalOutcome,
          model,
          attempt,
          totalAttempt,
        };
      } catch (error) {
        const record = error.attemptRecord || {
          model,
          status: error.statusCode || (error.isTimeout ? "timeout" : "error"),
          durationMs: 0,
          validJson: Boolean(error.validJson),
          rawOutput: error.rawOutput || error.message,
        };
        record.attempt = attempt;
        record.totalAttempt = totalAttempt;
        attempts.push(record);
        lastError = error;
        if (error.stopFallback || [400, 401, 403].includes(error.statusCode)) {
          error.attempts = attempts;
          error.exactPrompt = exactPrompt;
          throw error;
        }

        const retryable = error.isTimeout || RETRYABLE_STATUS_CODES.has(error.statusCode);
        if (retryable && attempt < MAX_ATTEMPTS_PER_MODEL) {
          const delay = RETRY_DELAYS_MS[attempt - 1] + Math.floor(randomImpl() * 500);
          if (deadline - Date.now() <= delay + 100) break;
          updateAiProgress(settings.requestId, {
            model,
            attempt: totalAttempt + 1,
            status: "retrying",
          });
          await sleepImpl(delay);
          continue;
        }
        break;
      }
    }
    if (deadline - Date.now() <= 100) break;
  }

  const failure = lastError || Object.assign(new Error("Gemini request budget expired."), {
    isTimeout: true,
  });
  failure.attempts = attempts;
  failure.exactPrompt = exactPrompt;
  updateAiProgress(settings.requestId, {
    model: attempts.length ? attempts[attempts.length - 1].model : MODELS[0],
    attempt: totalAttempt,
    status: "fallback",
  });
  throw failure;
}

function readFallbackResources() {
  const resources = JSON.parse(fs.readFileSync(FALLBACK_PATH, "utf8"));
  for (const type of TYPES) {
    if (!resources[type] || typeof resources[type] !== "object") {
      throw new Error(`Fallback resource for ${type} is missing.`);
    }
  }
  return resources;
}

function makeFallback(type, theme, optionsCount) {
  const resource = JSON.parse(JSON.stringify(readFallbackResources()[type]));
  resource.theme = theme;
  resource.type = type;
  if (type === "multiple_choice") {
    resource.questions = resource.questions.slice(0, MAX_QUESTIONS_PER_RESOURCE);
    resource.questions.forEach((question) => {
      question.options = question.options.slice(0, optionsCount);
      if (question.correctIndex >= question.options.length) {
        question.correctIndex = 0;
      }
    });
    const verification = verifyMultipleChoiceResource(resource, optionsCount, []);
    if (verification.errors.length > 0) {
      throw new Error(`Saved fallback for ${type} failed local review: ${verification.errors.join(" ")}`);
    }
    resource.questions = verification.validQuestions;
  }
  const validation = validateResource(resource, { theme, type, optionsCount });
  if (!validation.valid) {
    throw new Error(`Saved fallback for ${type} is invalid: ${validation.errors.join(" ")}`);
  }
  return resource;
}

function appendCallLog(entry) {
  fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
  if (!fs.existsSync(LOG_PATH)) fs.writeFileSync(LOG_PATH, "[]\n", "utf8");

  const descriptor = fs.openSync(LOG_PATH, "r+");
  try {
    const size = fs.fstatSync(descriptor).size;
    const buffer = Buffer.alloc(size);
    fs.readSync(descriptor, buffer, 0, size, 0);
    const contents = buffer.toString("utf8");
    const entries = JSON.parse(contents);
    if (!Array.isArray(entries)) throw new Error("AI calls log must be a JSON array.");
    const closingBracket = contents.lastIndexOf("]");
    if (closingBracket === -1) throw new Error("AI calls log has no closing array bracket.");
    const prefix = contents.slice(0, closingBracket).trimEnd();
    const separator = prefix.endsWith("[") ? "" : ",";
    const tail = `${separator}${JSON.stringify(entry)}]`;
    const position = Buffer.byteLength(prefix, "utf8");
    fs.ftruncateSync(descriptor, position);
    fs.writeSync(descriptor, tail, position, "utf8");
  } finally {
    fs.closeSync(descriptor);
  }
}

function redactSecret(value) {
  const apiKey = process.env.GEMINI_API_KEY;
  return String(value || "").split(apiKey || "\0").join(apiKey ? "[REDACTED]" : "");
}

function logServerError(endpoint, error) {
  const detail = redactSecret(error && (error.stack || error.message) || error);
  console.error(`${endpoint} failed: ${detail}`);
}

function shortReason(error) {
  const message = redactSecret(error && error.message || error);
  if (error && (error.isTimeout || error.statusCode === "timeout")) {
    return "Tempo limite da IA excedido.";
  }
  if (error && error.statusCode === 503) return "Modelo sobrecarregado (503).";
  if (error && error.statusCode === 429) return "Limite de pedidos atingido (429).";
  if (error && error.statusCode === 500) return "Erro temporário do modelo (500).";
  if (/GEMINI_API_KEY is missing/i.test(message)) return "A chave da API Gemini está ausente no servidor.";
  if (/Gemini HTTP (400|401|403)/i.test(message)) return "A chave ou o pedido Gemini foi rejeitado.";
  if (/Gemini HTTP 429/i.test(message)) return "O limite de pedidos Gemini foi atingido.";
  if (/Gemini HTTP 5\d\d|Gemini request failed/i.test(message)) return "O serviço Gemini está indisponível.";
  if (/valid JSON|JSON object|JSON response|Request body|theme|resource type|optionsCount/i.test(message)) {
    return "O pedido estava vazio ou tinha um formato inválido.";
  }
  if (/validation|failed validation/i.test(message)) return "A resposta da IA não passou na validação.";
  return "Não foi possível concluir o pedido de IA.";
}

function fallbackInput(body) {
  const candidateTheme = body && typeof body.theme === "string" ? body.theme.trim() : "";
  const candidateOptions = Number(body && body.optionsCount);
  return {
    theme: candidateTheme && candidateTheme.length <= 160 ? candidateTheme : "animais da quinta",
    type: body && TYPES.has(body.type) ? body.type : "multiple_choice",
    optionsCount: Number.isInteger(candidateOptions) && candidateOptions >= 2 && candidateOptions <= 5
      ? candidateOptions
      : 3,
  };
}

function makeApiFallback(pathname, error, body) {
  const reason = shortReason(error);
  if (pathname === "/api/generate") {
    const input = fallbackInput(body);
    return {
      resource: makeFallback(input.type, input.theme, input.optionsCount),
      source: "fallback",
      reason,
      validation: { valid: false, errors: [reason], fallbackUsed: true },
    };
  }
  if (pathname === "/api/grade") {
    const expected = body && body.expected;
    const answer = body && typeof body.answer === "string" ? body.answer : "";
    const validExpected = isNonEmptyString(expected) ||
      (Array.isArray(expected) && expected.length > 0 && expected.every(isNonEmptyString));
    const result = require("./js/grader.js").gradeLocally(validExpected ? expected : [], answer);
    return { ...result, source: "fallback", reason };
  }
  if (pathname === "/api/health") {
    return { ok: false, hasKey: Boolean(process.env.GEMINI_API_KEY), model: MODEL, source: "fallback", reason };
  }
  if (pathname === "/api/log") {
    return { entries: [], source: "fallback", reason };
  }
  if (pathname === "/api/ai-ping") {
    return { ok: false, model: MODEL, durationMs: 0, error: reason };
  }
  if (pathname === "/api/progress") {
    return { status: "unavailable", source: "fallback", reason };
  }
  return {
    resource: makeFallback("multiple_choice", "animais da quinta", 3),
    source: "fallback",
    reason,
  };
}

async function readJsonBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw Object.assign(new Error("Request body exceeds 64 KB."), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  if (size === 0) {
    throw Object.assign(new Error("Request body is empty."), { statusCode: 400 });
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { statusCode: 400 });
  }
}

function applyApiCors(request, response) {
  const origin = request.headers && request.headers.origin;
  response.setHeader("Vary", "Origin");
  if (!origin) return;
  try {
    const parsedOrigin = new URL(origin);
    if (
      parsedOrigin.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(parsedOrigin.hostname)
    ) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
  } catch {
    return;
  }
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(body);
}

function recordCall({
  endpoint,
  exactPrompt,
  rawOutput,
  validJson,
  source,
  errors,
  attempts,
  finalOutcome,
  status,
  durationMs,
}) {
  const entries = attempts && attempts.length
    ? attempts
    : [{
      model: MODEL,
      attempt: 0,
      totalAttempt: 0,
      status: status || "error",
      durationMs: durationMs || 0,
      rawOutput,
      validJson,
    }];
  for (const attempt of entries) {
    appendCallLog({
      timestamp: new Date().toISOString(),
      model: attempt.model || MODEL,
      endpoint,
      attempt: attempt.attempt || 0,
      totalAttempt: attempt.totalAttempt || attempt.attempt || 0,
      status: attempt.status || status || "error",
      durationMs: attempt.durationMs || durationMs || 0,
      finalOutcome: finalOutcome || { source },
      exactPrompt: redactSecret(exactPrompt),
      rawOutput: redactSecret(attempt.rawOutput || rawOutput),
      validJson: typeof attempt.validJson === "boolean" ? attempt.validJson : validJson,
      source,
      validationErrors: (attempt.validationErrors || errors || []).map(redactSecret),
    });
  }
}

async function handleAiPing(response) {
  const prompt = "ping";
  const systemPrompt = 'Return JSON with a "reply" field containing one word.';
  const exactPrompt = `SYSTEM:\n${systemPrompt}\n\nUSER:\n${prompt}`;
  const startedAt = Date.now();
  let attemptRecord;
  let failure;
  let rawOutput = "";
  let validJson = false;

  try {
    const result = await callGeminiAttempt(
      MODELS[0],
      systemPrompt,
      prompt,
      REQUEST_TIMEOUT_MS,
      fetch,
    );
    attemptRecord = result.attemptRecord;
    attemptRecord.attempt = 1;
    attemptRecord.totalAttempt = 1;
    rawOutput = result.rawOutput;
    validJson = attemptRecord.validJson;
    if (!result.value || typeof result.value.reply !== "string" ||
      result.value.reply.trim().split(/\s+/).length !== 1) {
      attemptRecord.validationErrors = ["reply must contain exactly one word."];
      throw Object.assign(new Error("Gemini ping response failed validation."), {
        attemptRecord,
        rawOutput,
        validJson,
      });
    }
  } catch (error) {
    failure = error;
    attemptRecord = error.attemptRecord || {
      model: MODELS[0],
      status: error.statusCode || "error",
      attempt: 1,
      totalAttempt: 1,
      durationMs: Date.now() - startedAt,
      rawOutput: error.rawOutput || error.message,
      validJson: Boolean(error.validJson),
    };
    attemptRecord.attempt = 1;
    attemptRecord.totalAttempt = 1;
    rawOutput = error.rawOutput || rawOutput;
    validJson = Boolean(error.validJson);
    logServerError("/api/ai-ping", error);
  }

  let reason = failure ? shortReason(failure) : null;
  const outcome = failure
    ? { source: "fallback", model: MODELS[0], attempt: 1, reason }
    : { source: "ai", model: MODELS[0], attempt: 1 };
  try {
    recordCall({
      endpoint: "/api/ai-ping",
      exactPrompt,
      rawOutput,
      validJson,
      source: outcome.source,
      attempts: [attemptRecord],
      finalOutcome: outcome,
      errors: attemptRecord.validationErrors || (reason ? [reason] : []),
    });
  } catch (error) {
    logServerError("/api/ai-ping call log", error);
    if (!failure) {
      failure = error;
      reason = "The AI responded, but its result could not be logged.";
    }
  }

  sendJson(response, 200, {
    ok: !failure,
    model: MODELS[0],
    durationMs: attemptRecord.durationMs || Date.now() - startedAt,
    error: reason,
  });
}

async function handleGenerate(request, response) {
  const body = await readJsonBody(request);
  request.apiBody = body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw Object.assign(new Error("Request body must be a JSON object."), { statusCode: 400 });
  }
  const theme = typeof body.theme === "string" ? body.theme.trim() : "";
  const type = body.type;
  const optionsCount = Number(body.optionsCount);
  if (!theme || theme.length > 160 || !TYPES.has(type) ||
    !Number.isInteger(optionsCount) || optionsCount < 2 || optionsCount > 5) {
    throw Object.assign(
      new Error("Provide a theme, resource type, and optionsCount from 2 to 5."),
      { statusCode: 400 },
    );
  }

  request.apiRequestId = typeof body.requestId === "string" &&
    /^[A-Za-z0-9_-]{1,80}$/.test(body.requestId)
    ? body.requestId
    : null;
  const isReplacement = body.replaceQuestionIndex !== undefined;
  const replacementIndex = Number(body.replaceQuestionIndex);
  if (isReplacement && (type !== "multiple_choice" ||
    !Number.isInteger(replacementIndex) ||
    replacementIndex < 0 ||
    replacementIndex >= MAX_QUESTIONS_PER_RESOURCE ||
    !MULTIPLE_CHOICE_KINDS.has(body.replaceQuestionKind))) {
    throw Object.assign(new Error("replaceQuestionIndex must identify a multiple-choice item."), {
      statusCode: 400,
    });
  }
  const excludedWords = Array.isArray(body.excludeWords)
    ? body.excludeWords.filter((word) => isNonEmptyString(word) && word.length <= 80)
      .slice(0, MAX_QUESTIONS_PER_RESOURCE)
    : [];
  const questionLimit = isReplacement ? 1 : MAX_QUESTIONS_PER_RESOURCE;
  const prompt = buildResourcePrompt(theme, type, optionsCount, isReplacement
    ? {
      regenerate: true,
      questionCount: 1,
      questionKind: body.replaceQuestionKind,
      excludeWords,
    }
    : undefined);
  const exactPrompt = `SYSTEM:\n${GENERATE_SYSTEM_PROMPT}\n\nUSER:\n${prompt}`;
  request.apiPrompt = exactPrompt;
  const generationCalls = [];
  const validationNotes = [];
  let outcome;
  let reason;
  let source = "ai";
  let resource;

  async function generateCandidate(candidatePrompt) {
    const candidateExactPrompt =
      `SYSTEM:\n${GENERATE_SYSTEM_PROMPT}\n\nUSER:\n${candidatePrompt}`;
    const call = { exactPrompt: candidateExactPrompt, validationErrors: [] };
    generationCalls.push(call);
    try {
      call.result = await callGemini(GENERATE_SYSTEM_PROMPT, candidatePrompt, {
        requestId: request.apiRequestId,
        validate: (value) => validateResourceStructure(
          value,
          { theme, type, optionsCount },
        ),
      });
      return call.result;
    } catch (error) {
      call.result = error;
      throw error;
    }
  }

  try {
    const generated = await generateCandidate(prompt);
    resource = generated.value;
    let lastSuccessfulGeneration = generated;
    if (type === "multiple_choice") {
      const initialReview = verifyMultipleChoiceResource(
        resource,
        optionsCount,
        excludedWords,
        questionLimit,
      );
      generationCalls[0].validationErrors.push(
        ...initialReview.errors,
        ...initialReview.corrections,
      );
      validationNotes.push(...initialReview.errors, ...initialReview.corrections);
      let acceptedQuestions = initialReview.validQuestions;
      const explanationInvalid = !hasArabicDiacritics(resource.explanation_ar);
      const hasRoom = acceptedQuestions.length < questionLimit;
      const needsRepair = explanationInvalid ||
        (initialReview.rejectedCount > 0 && hasRoom) ||
        acceptedQuestions.length === 0;

      if (needsRepair) {
        const remainingSlots = Math.max(0, questionLimit - acceptedQuestions.length);
        const regenerationLimit = Math.max(1, remainingSlots);
        const repairExcludedWords = [
          ...excludedWords,
          ...acceptedQuestions.map((question) => question.word),
        ];
        const repairPrompt = buildResourcePrompt(theme, type, optionsCount, {
          regenerate: true,
          questionCount: regenerationLimit,
          excludeWords: repairExcludedWords,
        });
        try {
          const regenerated = await generateCandidate(repairPrompt);
          lastSuccessfulGeneration = regenerated;
          const repairReview = verifyMultipleChoiceResource(
            regenerated.value,
            optionsCount,
            repairExcludedWords,
            regenerationLimit,
          );
          generationCalls[generationCalls.length - 1].validationErrors.push(
            ...repairReview.errors,
            ...repairReview.corrections,
          );
          validationNotes.push(...repairReview.errors, ...repairReview.corrections);
          acceptedQuestions = [
            ...acceptedQuestions,
            ...repairReview.validQuestions.slice(0, remainingSlots),
          ];
          if (explanationInvalid && hasArabicDiacritics(regenerated.value.explanation_ar)) {
            resource.explanation_ar = regenerated.value.explanation_ar;
          }
        } catch (error) {
          const repairFailure = `A nova geração falhou: ${shortReason(error)}`;
          generationCalls[generationCalls.length - 1].validationErrors.push(repairFailure);
          validationNotes.push(repairFailure);
        }
      }

      if (!hasArabicDiacritics(resource.explanation_ar)) {
        const fallbackExplanation = makeFallback(type, theme, optionsCount).explanation_ar;
        resource.explanation_ar = fallbackExplanation;
        const explanationNote = "A explicação foi substituída pela explicação de reserva.";
        validationNotes.push(explanationNote);
        generationCalls[generationCalls.length - 1].validationErrors.push(explanationNote);
      }

      resource.questions = acceptedQuestions.slice(0, questionLimit);
      if (resource.questions.length === 0) {
        source = "fallback";
        reason = "Nenhuma questão passou na verificação local; foi usado conteúdo de reserva.";
        resource = makeFallback(type, theme, optionsCount);
        validationNotes.push(reason);
      }
    }

    outcome = {
      ...lastSuccessfulGeneration.finalOutcome,
      source,
      ...(reason ? { reason } : {}),
    };
  } catch (error) {
    logServerError("/api/generate", error);
    reason = shortReason(error);
    source = "fallback";
    validationNotes.push(reason);
    const failedCall = generationCalls[generationCalls.length - 1];
    if (failedCall) failedCall.validationErrors.push(reason);
    request.apiAttempts = generationCalls.flatMap((call) =>
      call.result && call.result.attempts ? call.result.attempts : [],
    );
    const lastAttempt = error.attempts && error.attempts[error.attempts.length - 1];
    outcome = {
      source: "fallback",
      model: lastAttempt ? lastAttempt.model : MODELS[0],
      attempt: lastAttempt ? lastAttempt.attempt : 0,
      totalAttempt: lastAttempt ? lastAttempt.totalAttempt : 0,
      status: lastAttempt ? lastAttempt.status : error.statusCode || "error",
      reason,
    };
    resource = makeFallback(type, theme, optionsCount);
    updateAiProgress(request.apiRequestId, {
      ...outcome,
      attempt: outcome.totalAttempt,
      status: "fallback",
    });
  }

  request.apiAttempts = generationCalls.flatMap((call) =>
    call.result && call.result.attempts ? call.result.attempts : [],
  );
  for (const call of generationCalls) {
    const callResult = call.result;
    recordCall({
      endpoint: "/api/generate",
      exactPrompt: call.exactPrompt,
      rawOutput: callResult && callResult.rawOutput || "",
      validJson: Boolean(callResult && callResult.attemptRecord && callResult.attemptRecord.validJson),
      source: outcome.source,
      errors: call.validationErrors,
      attempts: callResult && callResult.attempts || [],
      finalOutcome: outcome,
    });
  }
  updateAiProgress(request.apiRequestId, {
    ...outcome,
    attempt: outcome.totalAttempt || outcome.attempt || 0,
    status: outcome.source === "fallback" ? "fallback" : "complete",
  });
  sendJson(response, 200, {
    resource,
    source: outcome.source,
    outcome,
    validation: {
      valid: outcome.source === "ai" && validationNotes.length === 0,
      errors: validationNotes,
      fallbackUsed: outcome.source === "fallback",
    },
    ...(reason ? { reason } : {}),
    ...(isReplacement ? { replacementIndex } : {}),
  });
}

async function handleGrade(request, response) {
  const body = await readJsonBody(request);
  request.apiBody = body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw Object.assign(new Error("Request body must be a JSON object."), { statusCode: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim() : "";
  const answer = typeof body.answer === "string" ? body.answer.trim() : "";
  const expected = body.expected;
  if (!question || !answer ||
    !(isNonEmptyString(expected) || (Array.isArray(expected) && expected.length > 0 &&
      expected.every(isNonEmptyString)))) {
    throw Object.assign(
      new Error("Provide question, expected answer(s), and the child's answer."),
      { statusCode: 400 },
    );
  }

  request.apiRequestId = typeof body.requestId === "string" &&
    /^[A-Za-z0-9_-]{1,80}$/.test(body.requestId)
    ? body.requestId
    : null;
  const prompt = buildGradePrompt({ question, expected, answer });
  const exactPrompt = `SYSTEM:\n${GRADE_SYSTEM_PROMPT}\n\nUSER:\n${prompt}`;
  request.apiPrompt = exactPrompt;
  let outcome;
  let reason;
  let callResult;
  let result;

  try {
    callResult = await callGemini(GRADE_SYSTEM_PROMPT, prompt, {
      requestId: request.apiRequestId,
      validate: validateGrade,
    });
    result = callResult.value;
    outcome = callResult.finalOutcome;
  } catch (error) {
    logServerError("/api/grade", error);
    callResult = error;
    request.apiAttempts = error.attempts || [];
    reason = shortReason(error);
    const lastAttempt = error.attempts && error.attempts[error.attempts.length - 1];
    outcome = {
      source: "fallback",
      model: lastAttempt ? lastAttempt.model : MODELS[0],
      attempt: lastAttempt ? lastAttempt.attempt : 0,
      totalAttempt: lastAttempt ? lastAttempt.totalAttempt : 0,
      status: lastAttempt ? lastAttempt.status : error.statusCode || "error",
      reason,
    };
    result = require("./js/grader.js").gradeLocally(expected, answer);
    updateAiProgress(request.apiRequestId, {
      ...outcome,
      attempt: outcome.totalAttempt,
      status: "fallback",
    });
  }

  const attempts = callResult.attempts || [];
  request.apiAttempts = attempts;
  recordCall({
    endpoint: "/api/grade",
    exactPrompt,
    rawOutput: callResult.rawOutput || "",
    validJson: Boolean(callResult.attemptRecord && callResult.attemptRecord.validJson),
    source: outcome.source,
    errors: callResult.validationErrors || (reason ? [reason] : []),
    attempts,
    finalOutcome: outcome,
  });
  const responseBody = {
    ...result,
    source: outcome.source,
    outcome,
    validation: {
      valid: outcome.source === "ai",
      errors: reason ? [reason] : [],
    },
  };
  if (reason) responseBody.reason = reason;
  sendJson(response, 200, responseBody);
}

function serveStatic(request, response, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendJson(response, 400, { error: "Malformed URL path." });
    return;
  }
  if (decodedPath.includes("\0") || /(^|\/)\.(?:env|git)(?:\/|$)/i.test(decodedPath) ||
    decodedPath.includes("ai-calls-log.json")) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }

  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  const filePath = path.resolve(ROOT, relativePath);
  if (!filePath.startsWith(`${ROOT}${path.sep}`) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }
  const contentTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".wav": "audio/wav",
  };
  const body = fs.readFileSync(filePath);
  response.writeHead(200, {
    "Content-Type": contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
    "Content-Length": body.length,
    "X-Content-Type-Options": "nosniff",
  });
  response.end(request.method === "HEAD" ? undefined : body);
}

async function handleApiRequest(request, response, pathname) {
  if (request.method === "OPTIONS") {
    sendJson(response, 200, { ok: true });
    return;
  }
  if (pathname === "/api/ai-ping") {
    if (request.method !== "GET") {
      throw Object.assign(new Error("AI ping endpoint requires GET."), { statusCode: 405 });
    }
    await handleAiPing(response);
    return;
  }
  if (pathname === "/api/health") {
    if (request.method !== "GET") {
      throw Object.assign(new Error("Health endpoint requires GET."), { statusCode: 405 });
    }
    sendJson(response, 200, {
      ok: true,
      hasKey: Boolean(process.env.GEMINI_API_KEY),
      model: MODEL,
    });
    return;
  }
  if (pathname === "/api/progress") {
    if (request.method !== "GET") {
      throw Object.assign(new Error("Progress endpoint requires GET."), { statusCode: 405 });
    }
    const requestId = new URL(request.url, "http://localhost").searchParams.get("id") || "";
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(requestId)) {
      throw Object.assign(new Error("A valid progress request id is required."), { statusCode: 400 });
    }
    const progress = AI_PROGRESS.get(requestId);
    sendJson(response, 200, progress
      ? { ...progress }
      : { status: "starting", model: MODELS[0], attempt: 1 });
    return;
  }
  if (pathname === "/api/generate") {
    if (request.method !== "POST") {
      throw Object.assign(new Error("Generate endpoint requires POST."), { statusCode: 405 });
    }
    await handleGenerate(request, response);
    return;
  }
  if (pathname === "/api/grade") {
    if (request.method !== "POST") {
      throw Object.assign(new Error("Grade endpoint requires POST."), { statusCode: 405 });
    }
    await handleGrade(request, response);
    return;
  }
  if (pathname === "/api/log") {
    if (request.method !== "GET") {
      throw Object.assign(new Error("Log endpoint requires GET."), { statusCode: 405 });
    }
    const entries = JSON.parse(fs.readFileSync(LOG_PATH, "utf8"));
    if (!Array.isArray(entries)) throw new Error("AI calls log must be a JSON array.");
    sendJson(response, 200, entries.slice(-20).reverse());
    return;
  }
  throw Object.assign(new Error("API endpoint not found."), { statusCode: 404 });
}

async function handleRequest(request, response) {
  let pathname = "";
  try {
    pathname = new URL(request.url, "http://localhost").pathname;
    if (pathname.startsWith("/api/")) {
      applyApiCors(request, response);
      await handleApiRequest(request, response, pathname);
      return;
    }
    serveStatic(request, response, pathname);
  } catch (error) {
    const endpoint = pathname.startsWith("/api/") ? pathname : "request";
    logServerError(endpoint, error);
    if (request.apiRequestId) {
      const lastAttempt = request.apiAttempts && request.apiAttempts[request.apiAttempts.length - 1];
      updateAiProgress(request.apiRequestId, {
        status: "fallback",
        model: lastAttempt ? lastAttempt.model : MODELS[0],
        attempt: lastAttempt ? lastAttempt.totalAttempt || lastAttempt.attempt : 0,
        reason: shortReason(error),
      });
    }
    if (pathname.startsWith("/api/")) {
      let fallbackBody;
      try {
        fallbackBody = makeApiFallback(pathname, error, request.apiBody);
      } catch (fallbackError) {
        logServerError(`${endpoint} fallback`, fallbackError);
        fallbackBody = {
          source: "fallback",
          reason: "The saved fallback resource could not be loaded.",
        };
      }
      if (pathname === "/api/generate" || pathname === "/api/grade") {
        try {
          recordCall({
            endpoint: pathname,
            exactPrompt: request.apiPrompt || "",
            rawOutput: error.message || error,
            validJson: false,
            source: "fallback",
            errors: [redactSecret(error.message || error)],
            attempts: request.apiAttempts || [],
            finalOutcome: {
              source: "fallback",
              reason: shortReason(error),
              status: error.statusCode || "error",
            },
            status: error.statusCode || "error",
          });
        } catch (logError) {
          logServerError(`${endpoint} call log`, logError);
        }
      }
      if (!response.writableEnded && !response.headersSent) {
        sendJson(response, error.statusCode || 200, fallbackBody);
      } else if (!response.writableEnded) {
        response.end();
      }
      return;
    }
    if (!response.headersSent && !response.writableEnded) {
      const status = error.statusCode || 500;
      sendJson(response, status, {
        error: status < 500 ? error.message : "The request could not be completed.",
      });
    } else if (!response.writableEnded) {
      response.end();
    }
  }
}

function createServer() {
  return http.createServer((request, response) => {
    handleRequest(request, response);
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, "127.0.0.1", () => {
    console.log(`Teacher mode server listening at http://127.0.0.1:${port}`);
  });
}

module.exports = {
  buildGradePrompt,
  buildResourcePrompt,
  callGemini,
  createServer,
  handleRequest,
  MODELS,
  makeFallback,
  makeApiFallback,
  readJsonBody,
  validateMultipleChoiceQuestion,
  validateGrade,
  validateResource,
  verifyMultipleChoiceResource,
};
