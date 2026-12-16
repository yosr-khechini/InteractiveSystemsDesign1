"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const test = require("node:test");
const vm = require("node:vm");
const {
  handleRequest,
  buildResourcePrompt,
  callGemini,
  makeApiFallback,
  makeFallback,
  MODELS,
  readJsonBody,
  validateMultipleChoiceQuestion,
  validateGrade,
  validateResource,
  verifyMultipleChoiceResource,
} = require("../server.js");
const { aiGrade, gradeLocally } = require("../js/grader.js");

async function withGeminiTestKey(callback) {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "unit-test-key";
  try {
    return await callback();
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
}

function geminiResponse(status, value) {
  const body = status >= 200 && status < 300
    ? { candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] }
    : { error: { message: "temporary test failure" } };
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "test response",
    text: async () => JSON.stringify(body),
  };
}

async function dispatchRequest(method, url, body) {
  const incoming = Readable.from(body === undefined
    ? []
    : [Buffer.from(JSON.stringify(body), "utf8")]);
  incoming.method = method;
  incoming.url = url;
  incoming.headers = {};
  const result = { headers: {}, statusCode: null, body: "" };
  const outgoing = {
    writableEnded: false,
    headersSent: false,
    setHeader(name, value) { result.headers[name.toLowerCase()] = value; },
    writeHead(statusCode, headers) {
      result.statusCode = statusCode;
      Object.entries(headers).forEach(([name, value]) => {
        result.headers[name.toLowerCase()] = value;
      });
      this.headersSent = true;
    },
    end(responseBody) {
      result.body = responseBody || "";
      this.writableEnded = true;
    },
  };
  await handleRequest(incoming, outgoing);
  result.json = JSON.parse(result.body);
  return result;
}

async function withCallLogBackup(callback) {
  const logPath = path.join(__dirname, "..", "tools", "ai-calls-log.json");
  const existed = fs.existsSync(logPath);
  const previous = existed ? fs.readFileSync(logPath) : null;
  try {
    return await callback(logPath);
  } finally {
    if (existed) fs.writeFileSync(logPath, previous);
    else if (fs.existsSync(logPath)) fs.unlinkSync(logPath);
  }
}

test("Gemini retries a 503 and records each attempt before succeeding", async () => {
  await withGeminiTestKey(async () => {
    let fetchCount = 0;
    const delays = [];
    const result = await callGemini("system", "prompt", {
      fetchImpl: async () => {
        fetchCount += 1;
        return fetchCount === 1
          ? geminiResponse(503)
          : geminiResponse(200, { ok: true });
      },
      sleepImpl: async (delay) => delays.push(delay),
      randomImpl: () => 0,
    });
    assert.deepEqual(delays, [2000]);
    assert.equal(result.value.ok, true);
    assert.deepEqual(result.attempts.map((attempt) => attempt.status), [503, 200]);
    assert.equal(result.attempt, 2);
    assert.equal(result.finalOutcome.model, MODELS[0]);
  });
});

test("Gemini retries 429 and 500 responses", async () => {
  await withGeminiTestKey(async () => {
    for (const status of [429, 500]) {
      let fetchCount = 0;
      const result = await callGemini("system", "prompt", {
        fetchImpl: async () => {
          fetchCount += 1;
          return fetchCount === 1
            ? geminiResponse(status)
            : geminiResponse(200, { ok: true });
        },
        sleepImpl: async () => {},
        randomImpl: () => 0,
      });
      assert.equal(result.value.ok, true);
      assert.deepEqual(result.attempts.map((attempt) => attempt.status), [status, 200]);
    }
  });
});

test("Gemini switches to a lighter model after exhausting primary retries", async () => {
  await withGeminiTestKey(async () => {
    const models = [];
    const result = await callGemini("system", "prompt", {
      budgetMs: 30_000,
      fetchImpl: async (url) => {
        const model = url.match(/models\/([^:]+)/)[1];
        models.push(model);
        return model === MODELS[0]
          ? geminiResponse(503)
          : geminiResponse(200, { ok: true });
      },
      sleepImpl: async () => {},
      randomImpl: () => 0,
    });
    assert.equal(result.value.ok, true);
    assert.deepEqual(models, [
      MODELS[0], MODELS[0], MODELS[0], MODELS[0], MODELS[1],
    ]);
    assert.equal(result.finalOutcome.model, MODELS[1]);
    assert.equal(result.finalOutcome.totalAttempt, 5);
    assert.equal(result.attempts.length, 5);
  });
});

test("configured model order is exact and multiple-choice prompts cap questions", () => {
  assert.deepEqual(MODELS, [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-flash-lite-latest",
  ]);
  const prompt = buildResourcePrompt("animais", "multiple_choice", 3);
  assert.match(prompt, /at most 2 questions/);
  const resource = makeFallback("multiple_choice", "animais", 3);
  assert.ok(resource.questions.length <= 2);
});

test("local question checks correct first letters and reject unsafe literacy items", () => {
  const firstLetter = validateMultipleChoiceQuestion({
    kind: "first_letter",
    word: "إِبِلٌ",
    prompt_ar: "مَا الحَرْفُ الأَوَّلُ فِي كَلِمَةِ إِبِلٍ؟",
    options: ["أَ", "بَ", "تَ"],
    correctIndex: 1,
  }, 3, []);
  assert.equal(firstLetter.valid, true);
  assert.equal(firstLetter.question.correctIndex, 0);
  assert.equal(firstLetter.corrections.length, 1);

  const duplicateOptions = validateMultipleChoiceQuestion({
    kind: "which_word",
    word: "بَطَّةٌ",
    prompt_ar: "أَيْنَ كَلِمَةُ بَطَّةٌ؟",
    options: ["بَطَّةٌ", "قِطَّةٌ", "قِطَّةٌ"],
    correctIndex: 0,
  }, 3, []);
  assert.equal(duplicateOptions.valid, false);
  assert.ok(duplicateOptions.errors.some((error) => error.includes("duplicadas")));

  const forbiddenKind = validateMultipleChoiceQuestion({
    kind: "letter_count",
    word: "أَسَدٌ",
    prompt_ar: "مَا الحَرْفُ الأَوَّلُ فِي كَلِمَةِ أَسَدٍ؟",
    options: ["أَ", "بَ", "تَ"],
    correctIndex: 0,
  }, 3, []);
  assert.equal(forbiddenKind.valid, false);
  assert.ok(forbiddenKind.errors.some((error) => error.includes("tipo de questão")));

  const undiacritized = validateMultipleChoiceQuestion({
    kind: "first_letter",
    word: "اسد",
    prompt_ar: "ما الحرف الأول في كلمة اسد؟",
    options: ["أ", "ب", "ت"],
    correctIndex: 0,
  }, 3, []);
  assert.equal(undiacritized.valid, false);
  assert.ok(undiacritized.errors.some((error) => error.includes("diacríticos")));

  const overlong = validateMultipleChoiceQuestion({
    kind: "first_letter",
    word: "مُسْتَكْتِبٌ",
    prompt_ar: "مَا الحَرْفُ الأَوَّلُ فِي كَلِمَةِ مُسْتَكْتِبٍ؟",
    options: ["مَ", "سَ", "تَ"],
    correctIndex: 0,
  }, 3, []);
  assert.equal(overlong.valid, false);
  assert.ok(overlong.errors.some((error) => error.includes("2 a 4 letras")));

  const capped = verifyMultipleChoiceResource({
    explanation_ar: "اِسْتَمِعْ إِلَى السُّؤَالِ.",
    questions: [firstLetter.question, firstLetter.question, firstLetter.question],
  }, 3, []);
  assert.equal(capped.validQuestions.length, 2);
  assert.equal(capped.rejectedCount, 1);
});

test("generation corrects locally and regenerates rejected items once", async () => {
  const firstResponse = {
    theme: "animais",
    type: "multiple_choice",
    explanation_ar: "اِسْتَمِعْ إِلَى السُّؤَالِ.",
    questions: [
      {
        kind: "first_letter",
        word: "أَسَدٌ",
        prompt_ar: "مَا الحَرْفُ الأَوَّلُ فِي كَلِمَةِ أَسَدٍ؟",
        options: ["أَ", "بَ", "تَ"],
        correctIndex: 2,
      },
      {
        kind: "letter_count",
        word: "أَسَدٌ",
        prompt_ar: "مَا صَوْتُ البَقَرَةِ؟",
        options: ["أَسَدٌ", "بَطَّةٌ", "قَمَرٌ"],
        correctIndex: 0,
      },
    ],
  };
  const regeneratedResponse = {
    theme: "animais",
    type: "multiple_choice",
    explanation_ar: "اِسْتَمِعْ إِلَى السُّؤَالِ.",
    questions: [
      {
        kind: "which_word",
        word: "بَطَّةٌ",
        prompt_ar: "أَيْنَ كَلِمَةُ بَطَّةٌ؟",
        options: ["بَطَّةٌ", "قِطَّةٌ", "حِصَانٌ"],
        correctIndex: 0,
      },
    ],
  };
  const previousFetch = global.fetch;
  try {
    await withCallLogBackup(async (logPath) => withGeminiTestKey(async () => {
      let fetchCount = 0;
      global.fetch = async (url, options) => {
        assert.ok(url.includes(`/models/${MODELS[0]}:`));
        const prompt = JSON.parse(options.body).contents[0].parts[0].text;
        if (fetchCount === 0) assert.match(prompt, /at most 2 questions/);
        else assert.match(prompt, /replacement question/);
        fetchCount += 1;
        return geminiResponse(200, fetchCount === 1 ? firstResponse : regeneratedResponse);
      };

      const response = await dispatchRequest("POST", "/api/generate", {
        theme: "animais",
        type: "multiple_choice",
        optionsCount: 3,
      });
      assert.equal(response.statusCode, 200);
      assert.equal(response.json.source, "ai");
      assert.equal(fetchCount, 2);
      assert.equal(response.json.resource.questions.length, 2);
      assert.equal(response.json.resource.questions[0].correctIndex, 0);
      assert.equal(response.json.resource.questions[0].verifiedByCode, true);
      assert.equal(response.json.resource.questions[1].verifiedByCode, true);
      assert.ok(response.json.validation.errors.some((error) => error.includes("rejeitada")));
      assert.ok(response.json.validation.errors.some((error) => error.includes("corrigido")));
      const entries = JSON.parse(fs.readFileSync(logPath, "utf8")).slice(-2);
      assert.ok(entries.some((entry) =>
        entry.validationErrors.some((error) => error.includes("rejeitada")),
      ));
    }));
  } finally {
    global.fetch = previousFetch;
  }
});

test("generation uses verified fallback when regeneration leaves no valid items", async () => {
  const invalidResource = {
    theme: "animais",
    type: "multiple_choice",
    explanation_ar: "اِسْتَمِعْ إِلَى السُّؤَالِ.",
    questions: [{
      kind: "letter_count",
      word: "أَسَدٌ",
      prompt_ar: "مَا صَوْتُ البَقَرَةِ؟",
      options: ["أَسَدٌ", "بَطَّةٌ", "قَمَرٌ"],
      correctIndex: 0,
    }],
  };
  const previousFetch = global.fetch;
  try {
    await withCallLogBackup(async () => withGeminiTestKey(async () => {
      let fetchCount = 0;
      global.fetch = async () => {
        fetchCount += 1;
        return geminiResponse(200, invalidResource);
      };
      const response = await dispatchRequest("POST", "/api/generate", {
        theme: "animais",
        type: "multiple_choice",
        optionsCount: 3,
      });
      assert.equal(fetchCount, 2);
      assert.equal(response.json.source, "fallback");
      assert.equal(response.json.resource.questions.length, 1);
      assert.equal(response.json.resource.questions[0].verifiedByCode, true);
      assert.ok(response.json.validation.errors.some((error) =>
        error.includes("conteúdo de reserva"),
      ));
    }));
  } finally {
    global.fetch = previousFetch;
  }
});

test("Gemini does not retry authentication or request errors", async () => {
  await withGeminiTestKey(async () => {
    let fetchCount = 0;
    await assert.rejects(callGemini("system", "prompt", {
      fetchImpl: async () => {
        fetchCount += 1;
        return geminiResponse(401);
      },
      sleepImpl: async () => {},
    }), /Gemini HTTP 401/);
    assert.equal(fetchCount, 1);
  });
});

test("Gemini retries a timed-out request", async () => {
  await withGeminiTestKey(async () => {
    let fetchCount = 0;
    const result = await callGemini("system", "prompt", {
      fetchImpl: async () => {
        fetchCount += 1;
        if (fetchCount === 1) {
          const error = new Error("The operation was aborted due to timeout");
          error.name = "AbortError";
          throw error;
        }
        return geminiResponse(200, { ok: true });
      },
      sleepImpl: async () => {},
      randomImpl: () => 0,
    });
    assert.equal(result.value.ok, true);
    assert.deepEqual(result.attempts.map((attempt) => attempt.status), ["timeout", 200]);
  });
});

test("Gemini retries when reading the response times out", async () => {
  await withGeminiTestKey(async () => {
    let fetchCount = 0;
    const result = await callGemini("system", "prompt", {
      fetchImpl: async () => {
        fetchCount += 1;
        if (fetchCount === 1) {
          return {
            ok: true,
            status: 200,
            text: async () => {
              const error = new Error("response timed out");
              error.name = "AbortError";
              throw error;
            },
          };
        }
        return geminiResponse(200, { ok: true });
      },
      sleepImpl: async () => {},
      randomImpl: () => 0,
    });
    assert.equal(result.value.ok, true);
    assert.deepEqual(result.attempts.map((attempt) => attempt.status), ["timeout", 200]);
  });
});

test("saved fallback resources validate for every supported type", () => {
  const types = ["multiple_choice", "fill_blank", "matching", "open_answer"];
  for (const type of types) {
    const resource = makeFallback(type, "teste", 3);
    assert.equal(resource.theme, "teste");
    assert.equal(resource.type, type);
    assert.equal(
      validateResource(resource, { theme: "teste", type, optionsCount: 3 }).valid,
      true,
    );
  }
});

test("multiple-choice fallback adapts to 2-5 requested options", () => {
  for (const optionsCount of [2, 3, 4, 5]) {
    const resource = makeFallback("multiple_choice", "animais", optionsCount);
    const question = resource.questions[0];
    assert.equal(question.options.length, optionsCount);
    assert.ok(question.correctIndex >= 0 && question.correctIndex < optionsCount);
  }
});

test("resource validation rejects incorrect option counts and Arabic omissions", () => {
  const resource = makeFallback("multiple_choice", "animais", 3);
  resource.questions[0].options.pop();
  resource.explanation_ar = "This explanation has no Arabic.";
  const result = validateResource(resource, {
    theme: "animais",
    type: "multiple_choice",
    optionsCount: 3,
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("opções")));
  assert.ok(result.errors.some((error) => error.includes("explanation_ar")));
});

test("grade output validation and local Arabic comparison work", () => {
  assert.equal(validateGrade({
    correct: true,
    feedback_ar: "أَحْسَنْتَ!",
    note_for_teacher: "A local note.",
  }).valid, true);
  assert.equal(gradeLocally(["أَسَد", "بَطَّة"], "اسد").correct, true);
  assert.equal(gradeLocally("أَسَد", "قَمَر").correct, false);
});

test("empty and malformed request bodies fail safely", async () => {
  await assert.rejects(readJsonBody(Readable.from([])), /empty/i);
  await assert.rejects(
    readJsonBody(Readable.from([Buffer.from("{broken", "utf8")])),
    /valid JSON/i,
  );
});

test("API generation errors have a valid resource fallback and a short reason", () => {
  const body = { theme: "animais", type: "multiple_choice", optionsCount: 2 };
  const result = makeApiFallback("/api/generate", new Error("Gemini HTTP 401: rejected"), body);
  assert.equal(result.source, "fallback");
  assert.equal(result.resource.theme, body.theme);
  assert.equal(result.resource.questions[0].options.length, 2);
  assert.ok(result.reason.length > 0 && result.reason.length < 100);
});

test("health and OPTIONS return JSON without starting a server", async () => {
  async function request(method, url, headers) {
    const incoming = Readable.from([]);
    incoming.method = method;
    incoming.url = url;
    incoming.headers = headers || {};
    const result = { headers: {}, statusCode: null, body: "" };
    const outgoing = {
      writableEnded: false,
      headersSent: false,
      setHeader(name, value) { result.headers[name.toLowerCase()] = value; },
      writeHead(statusCode, responseHeaders) {
        result.statusCode = statusCode;
        Object.entries(responseHeaders).forEach(([name, value]) => {
          result.headers[name.toLowerCase()] = value;
        });
        this.headersSent = true;
      },
      end(body) {
        result.body = body || "";
        this.writableEnded = true;
      },
    };
    await handleRequest(incoming, outgoing);
    result.json = JSON.parse(result.body);
    return result;
  }

  const previousKey = process.env.GEMINI_API_KEY;
  const testKey = "unit-test-key-not-a-secret";
  process.env.GEMINI_API_KEY = testKey;
  try {
    const health = await request("GET", "/api/health");
    assert.equal(health.statusCode, 200);
    assert.equal(health.headers["content-type"], "application/json; charset=utf-8");
    assert.equal(health.json.ok, true);
    assert.equal(health.json.hasKey, true);
    assert.equal(typeof health.json.model, "string");
    assert.deepEqual(Object.keys(health.json).sort(), ["hasKey", "model", "ok"]);
    assert.equal(health.body.includes(testKey), false);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }

  const options = await request("OPTIONS", "/api/generate", {
    origin: "http://localhost:5500",
  });
  assert.equal(options.statusCode, 200);
  assert.equal(options.json.ok, true);
  assert.equal(options.headers["access-control-allow-origin"], "http://localhost:5500");
});

test("AI ping uses the first model once and returns timing details", async () => {
  const logPath = path.join(__dirname, "..", "tools", "ai-calls-log.json");
  const hadLog = fs.existsSync(logPath);
  const originalLog = hadLog ? fs.readFileSync(logPath) : null;
  const originalFetch = global.fetch;
  try {
    await withGeminiTestKey(async () => {
      global.fetch = async (url, options) => {
        assert.ok(url.includes(`/models/${MODELS[0]}:`));
        assert.equal(JSON.parse(options.body).generationConfig.responseMimeType, "application/json");
        return geminiResponse(200, { reply: "pong" });
      };
      const incoming = Readable.from([]);
      incoming.method = "GET";
      incoming.url = "/api/ai-ping";
      incoming.headers = {};
      const result = { headers: {}, statusCode: null, body: "" };
      const outgoing = {
        writableEnded: false,
        headersSent: false,
        setHeader(name, value) { result.headers[name.toLowerCase()] = value; },
        writeHead(statusCode, headers) {
          result.statusCode = statusCode;
          Object.entries(headers).forEach(([name, value]) => {
            result.headers[name.toLowerCase()] = value;
          });
          this.headersSent = true;
        },
        end(body) {
          result.body = body || "";
          this.writableEnded = true;
        },
      };
      await handleRequest(incoming, outgoing);
      const response = JSON.parse(result.body);
      assert.equal(result.statusCode, 200);
      assert.equal(response.ok, true);
      assert.equal(response.model, MODELS[0]);
      assert.equal(typeof response.durationMs, "number");
      assert.equal(response.error, null);
      const entries = JSON.parse(fs.readFileSync(logPath, "utf8"));
      const ping = entries[entries.length - 1];
      assert.equal(ping.endpoint, "/api/ai-ping");
      assert.equal(ping.model, MODELS[0]);
      assert.equal(ping.exactPrompt.endsWith("ping"), true);
    });
  } finally {
    global.fetch = originalFetch;
    if (hadLog) fs.writeFileSync(logPath, originalLog);
    else if (fs.existsSync(logPath)) fs.unlinkSync(logPath);
  }
});

test("AI grading falls back locally for empty, invalid, and failed responses", async () => {
  const originalFetch = global.fetch;
  const payload = { question: "أَيْنَ الأَسَدُ؟", expected: "أَسَد", answer: "اسد" };
  try {
    for (const response of [
      { ok: true, text: async () => "" },
      { ok: true, text: async () => "<html>not JSON</html>" },
      { ok: false, text: async () => '{"error":"unavailable"}' },
    ]) {
      global.fetch = async () => response;
      const result = await aiGrade(payload);
      assert.equal(result.correct, true);
      assert.equal(result.source, "fallback");
    }
  } finally {
    global.fetch = originalFetch;
  }
});

test("the browser fallback copy matches the saved fallback resources", () => {
  const context = { window: {} };
  const script = fs.readFileSync(
    path.join(__dirname, "..", "js", "teacher-fallbacks.js"),
    "utf8",
  );
  vm.runInNewContext(script, context);
  const saved = JSON.parse(fs.readFileSync(
    path.join(__dirname, "..", "data", "fallback-resources.json"),
    "utf8",
  ));
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.window.TeacherFallbackResources)),
    saved,
  );
});
