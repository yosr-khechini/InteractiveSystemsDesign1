# RESULTS_PROMPTS.md: prompts and results for the report (Resultados)

> Use this file as the evidence base for section 3 (Resultados) and section 4
> (Discussão crítica). It is pre-filled ONLY with events that really happened in
> this project (24-25 November 2026). Anything not confirmed is marked
> `[TODO]`. Never fill a TODO with a guess: check it, or leave it out of the report.
> Keep it next to `AI_LOG.md` (which holds the full prompt-by-prompt log).

---

## 1. Summary table (one row per AI use)

| ID | Task | Tool / model | Prompt (short) | Result | Verdict | Used in report |
|---|---|---|---|---|---|---|
| RES-01 | Illustrations for the 28 words | Gemini image generation `[TODO: exact model name shown in the app]` | Style-lock prompt, then one subject per message | 28 PNG files exist in `assets/img/` | Accepted after review `[TODO: defects and retries]` | Results, Methodology |
| RES-02 | Pre-generated Arabic audio | Gemini TTS (free tier) | Script `tools/generate-audio.js`, one clip per word/letter | Audio folders did not exist when checked; free-tier limit reached | Not completed `[TODO: update if finished later]` | Discussion (limits) |
| RES-03 | Teacher mode: live resource generation | Gemini text models via `server.js` | Theme + resource type + options count | Worked live once models were fixed (badge "gerado por IA") | Accepted with reservations | Results, Discussion |
| RES-04 | Fallback content | Saved JSON (no AI) | n/a | Shown when AI fails; unrelated to typed theme | Works as safety net | Methodology, Discussion |
| RES-05 | Local grading of open answers | Rule-based `js/grader.js` | n/a | `[TODO: test results]` | `[TODO]` | Results |
| RES-06 | Browser speech (speechSynthesis) | Browser built-in Arabic voice | n/a | Silent on the first test machine; later reported solved | Unreliable across devices | Discussion |

---

## 2. Detailed entries (real events)

### RES-01: Illustrations (Gemini image generation)
- **Date:** 24-25 Nov 2026 `[TODO: exact dates]`
- **Prompts used:** a style-lock prompt (flat vector, bright colours, thick soft
  outlines, one subject, plain white background, square, no text, nothing
  religious), followed by one message per word: "Next image: {subject}. Same
  style as before."
- **Result:** 28 PNG files confirmed in `assets/img/` (counted with PowerShell).
- **Decisions:** the word for ث was changed from ثَلْج (snow) to ثَعْلَب (fox)
  because white snow disappears on a white background.
- **To fill in:** `[TODO: images regenerated: _ / 28]`, `[TODO: defects found
  (wrong anatomy, hidden text, watermark, cultural issues)]`, `[TODO: model name]`.

### RES-02: Pre-generated audio (Gemini TTS) and the free-tier limit
- **What was tried:** a Node script (`tools/generate-audio.js`) generating one
  clip per word, letter name and letter sound.
- **What was found:** when checked, `assets/audio/words`, `letters` and `sounds`
  did not exist (0 files). The images folder had 28 files.
- **Cause (from Google AI Studio's Rate Limit page, free tier):** the Gemini
  TTS model allowed **3 requests per minute and 10 per day**; the page showed
  usage of **4 of 3 per minute and 6 of 10 for the day**, with a message that a
  rate limit had been reached. For comparison, the text models used in Teacher
  mode allowed 15 requests per minute and 500 per day.
- **Consequence:** about 28 words + 28 letter names + more clips cannot be
  generated on a 10-per-day limit.
- **Alternatives considered:** a second key (the limit belongs to the Google
  project, and using several accounts may break the terms of use, so it was not
  relied on); Microsoft Edge neural voices through `edge-tts` (no daily
  quota); paid billing (not chosen). `[TODO: which one was finally used]`
- **Use in report:** strong Discussion example on quotas and service dependence.
  Do not describe pre-generated audio as done unless the files exist.

### RES-03: Teacher mode, live generation
**Sequence of events (all in the server terminal / logs):**
1. First attempts failed with `Gemini HTTP 503: This model is currently
   experiencing high demand`, then with `The operation was aborted due to timeout`.
   The app handled both by showing saved fallback content with a Portuguese
   message instead of crashing.
2. A direct test of model names (same day) with a one-word prompt gave:

| Model | Result |
|---|---|
| gemini-2.5-flash-lite | 404 after 0.4 s (listed by ListModels but not callable this way) |
| gemini-3.5-flash-lite | OK in 0.7 s |
| gemini-flash-lite-latest | OK in 1.0 s |
| gemini-3.1-flash-lite | OK in 1.3 s |
| gemini-flash-latest | 503 after 1.7 s |
| gemini-3.5-flash | OK in 8.0 s |
| gemini-2.5-flash | 404 after 0.2 s |

3. Model order chosen: `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`,
   then `gemini-flash-lite-latest` (fast first; the slow and failing ones removed).
   Retries, a per-attempt timeout and a content fallback were added.
4. **A live generation worked:** theme "vaca" (cow), type "Escolha múltipla",
   4 options; the preview showed the badge "gerado por IA".

**Quality of the output (real observation):**
- The generated question was "ما صوت البقرة؟" (what sound does the cow make?).
  It is a general-knowledge question, not a literacy exercise, and the answer
  options were obscure words unsuitable for ages 3-4.
- Cause: the prompt only gave a theme, so the model followed the topic but not
  the pedagogy.
- `[TODO: ask the native speaker whether the options and the "correct" answer were
  right, and record their answer]`
- Fix attempted: restrict question types to literacy types, check answers in code,
  and add a teacher "Aceitar / Gerar de novo" step `[TODO: confirm it was built]`.

**Automated tests:** Copilot reported 15, then 17, passing tests for retry,
timeout, model fallback and non-retryable errors. These used mocks; **no live
Gemini request was made by those tests.**

### RES-04: Fallback content
- When live generation failed, the page showed "conteúdo de reserva" (reserve
  content). The saved example is about a lion (أَسَد) and does not match the
  typed theme ("vaca"), which is confusing for a teacher.
- Improvement requested: label the fallback clearly as an unrelated example.
- Screenshot kept as evidence that the fallback works and what it looks like.

### RES-05: Environment and tooling problems (Methodology / Discussion)
- **Key not seen by the server:** the page showed "chave: ausente" although a
  key existed. Cause: an older `node server.js` was still running on port 3000
  (error `EADDRINUSE`), so the new process (started with the env file) never
  ran. The old process was found with `netstat` / `Get-NetTCPConnection` and
  stopped (PID 31400), then the server was started with
  `node --env-file=.env server.js`; the status changed to "presente".
- **Stuck background command:** Copilot started a test web server
  (`python -m http.server 8766`) that kept running for about 36 minutes and left
  several browser views open. A rule against background commands was added to the
  Copilot instructions.
- **Lesson:** vibe-coding agents can leave processes running; human supervision
  is needed.

### RES-06: Browser speech
- The first test produced no sound. Likely cause (not verified): no Arabic voice
  installed in the browser used (Brave on Windows, French locale).
- Later reported as solved `[TODO: record exactly what fixed it and which voice]`.
- Lesson: speech from the browser depends on the device, so a tablet in a
  classroom may stay silent; a fallback chain and pre-generated audio are needed.

---

## 3. Counters (fill with real numbers before writing)

- Images needing more than one attempt: `[TODO]` / 28
- Words with pronunciation problems in the audio: `[TODO]` / 28 (only if audio exists)
- Gemini text calls: total `[TODO]`, failed (503) `[TODO]`, timeouts `[TODO]`, 404 `[TODO]`
  (count from `tools/ai-calls-log.json`)
- Generated questions judged unsuitable by me or the native speaker: `[TODO]` of `[TODO]`
- Local grader test cases correct: `[TODO]` / `[TODO]`

---

## 4. Screenshots to take (with file names)

| File | Shows |
|---|---|
| shot-01-home.png | Home page, fitting the window |
| shot-02-analysis.png | التحليل step with large letters |
| shot-03-synthesis.png | تركيبها step, tiles and circles |
| shot-04-harakat.png | Coloured harakat with the toggle |
| shot-05-teacher-ai.png | Teacher mode result with the "gerado por IA" badge |
| shot-06-odd-question.png | The off-pedagogy question (evidence for the discussion) |
| shot-07-fallback.png | Fallback content with the badge |
| shot-08-ratelimit.png | AI Studio rate-limit page (crop out the email address) |
| shot-09-ai-log.png | "Ver registo de IA" |
| shot-10-error-503.png | Terminal showing the 503 and timeout errors (hide any key) |

---

## 5. How to turn this into the Results section

1. One short paragraph per RES entry: what was asked, what the tool returned, what
   the human had to fix.
2. A table of 4-6 prompts with their results (RES-01, RES-03 and the odd question
   are the best examples).
3. Put failures next to successes: they are your evidence for the critical
   discussion (quota limits, 503 and timeouts, off-pedagogy output, unreliable
   browser speech).
4. Describe only what exists. Anything marked TODO that you cannot confirm goes
   under "trabalho futuro" or is left out.
