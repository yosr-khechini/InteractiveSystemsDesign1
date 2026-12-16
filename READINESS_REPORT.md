# Submission Readiness Report

**Assessment date:** 25 November 2026  
**Scope:** Read-only source, asset, log, and test inspection. No server or browser was started.

## Verdict

- **NOT READY** for submission: several required Moodle deliverables are absent, and the live/browser experience has not been verified in this assessment.
- The source and data implement a substantial prototype; the focused Node suite passed **39/39**, but that does not verify actual layout, Arabic speech, or live Gemini availability.
- Main risks: incomplete audio wiring, misleading fallback theme, placeholder accessibility labels, incomplete/contradictory evidence logs, and no PDF, presentation, or demo video in the workspace.

**Status terms:** `VERIFIED` means confirmed from a file, log, or command run here; `NOT VERIFIED` means evidence is insufficient or a live/browser check was not done; `MISSING` means the expected asset or deliverable was not found.

## Findings summary

| Area | Status | Evidence | Fix | Effort (minutes) |
|---|---|---|---|---:|
| Assignment coverage | **PARTLY MET — VERIFIED in code; runtime NOT VERIFIED** | Four Teacher activity types exist; media and live AI coverage are partial. | Complete and verify media support and live grading; see A. | 30–60 |
| Gemini and fallbacks | **PARTLY VERIFIED** | Current source has the requested model order/retries; logs show 21 fallback outcomes and only 2 AI-source outcomes. | Run a controlled live generation/grading check and record results. | 15–25 |
| Secrets / Git | **PARTLY VERIFIED** | `.env` is non-empty and `.gitignore` lists it; no Git metadata exists to check tracking. | Confirm `.env` is ignored and untracked in the actual repository. | 5–10 |
| Arabic data | **VERIFIED with one difference** | 28 words reconstruct from segments; `ثَعْلَب` differs from the brief's `ثَلْج`. | Keep the stated content decision; make the report explain it. | 5–10 |
| Assets | **PARTLY MET — inventory VERIFIED** | 28/28 images resolve; 14 audio WAVs exist, but references are incomplete. | Verify and link usable audio; generate/review missing audio only if time allows. | 20–45 |
| Tests / syntax | **VERIFIED** | 39 focused tests pass; `server.js` and `app.js` syntax checks pass. | No immediate fix; retain the focused test command. | 0 |
| Layout / navigation | **NOT VERIFIED in browser** | CSS and hash-routing source are present; no browser check/screenshots were made here. | Verify the five target viewports and all tab/hash routes. | 15–25 |
| Accessibility | **PARTLY MET — VERIFIED in source** | Focus, reduced-motion, legend, and many 64px controls exist; several TODO labels remain. | Replace TODO labels and check keyboard/screen-reader output. | 10–20 |
| Documentation | **PARTLY MET — VERIFIED in files** | Existing logs preserve real data but also contain empty rows, TODO counters, and stale audio claims. | Reconcile dated facts; do not rewrite historical entries. | 15–25 |
| Moodle package | **MISSING** | No PDF, slide deck, video, or submission folder was found. | Produce the PDF/slides/video or a verified link, then package and test privately. | 60+ |

## A. Assignment requirements

| Requirement | Assessment | Evidence and remaining gap |
|---|---|---|
| 1. Teacher enters a theme and resource/question type | **MET — VERIFIED in source** | The form in [index.html](./index.html) supplies `theme`, `type`, and option count; [js/teacher.js](./js/teacher.js) sends these to `/api/generate`. |
| 2. Generative AI output; distinguish live, pre-generated, and fixed fallback | **PARTLY MET — code and logs VERIFIED; live service NOT VERIFIED here** | [server.js](./server.js) calls Gemini for live text resources and grading, with saved resources/local grading as fixed fallbacks. [tools/ai-calls-log.json](./tools/ai-calls-log.json) has 23 generation-attempt records: 2 end with `source: ai`, 21 with `source: fallback`; only 8 records say `validJson: true`. [tools/audio-log.json](./tools/audio-log.json) has 21 Gemini-provider records among 32 total, with 14 marked successful and 18 failed; 14 WAV files currently exist, so some audio is pre-generated. The 28 PNGs exist, but image-generation provenance and per-image human review are not evidenced. The brief's target of at least three AI modalities is therefore not established: text and audio have evidence, image generation does not; no live multimodal generation is implemented or verified. |
| 3. At least two types of output resources | **PARTLY MET — VERIFIED in source/assets** | Teacher mode offers multiple choice, fill-in, matching, and open answer. Images and some audio also exist, but audio coverage and metadata are incomplete, and image-generation provenance is not documented. |
| 4. Multiple choice with variable options | **MET — VERIFIED in source/tests** | [server.js](./server.js) validates 2–5 options; the Teacher form exposes 2–5. Local literacy-question validation and fallback behavior are covered by tests. |
| 5. Questions supported by images, sounds, or video | **PARTLY MET — VERIFIED in source** | [js/teacher.js](./js/teacher.js), `appendQuestionMedia`, shows an image and speaker for words matching the 28-word dataset. Arbitrary generated words have no guaranteed media match; no video resource was found. |
| 6. Matching games | **PARTLY MET — VERIFIED in source** | `renderMatching` in [js/teacher.js](./js/teacher.js) implements tap-to-match words and concepts, with an image when a dataset word matches. It is not a drag interaction, and image support is conditional. |
| 7. Fill-in-the-blank or word-part joining | **MET — VERIFIED in source/tests** | `renderFillBlank` in [js/teacher.js](./js/teacher.js) presents a missing-letter choice activity; game-state tests cover segment placement. |
| 8. Short open answers generated and graded by AI, including unavailable-AI behavior | **PARTLY MET — code/tests VERIFIED; live grading NOT VERIFIED** | The Teacher panel accepts an answer typed by the teacher and calls `/api/grade`; [js/grader.js](./js/grader.js) supplies local comparison if AI fails. The AI log currently contains no `/api/grade` records, and no live grading result was checked. |
| 9. Simple automatic right/wrong feedback | **MET in code — runtime NOT VERIFIED** | Teacher activities add success/retry feedback and sound effects; the game code has gentle retry and completion paths. No child or teacher usability test is recorded. |

### Rubric estimate (not an official grade)

| Criterion | Estimate | Evidence-based reason |
|---|---:|---|
| Quality of interaction (5) | **2.5–3.5 / 5** | RTL child game, songs, Teacher activities, large primary controls, and a shared audio fallback are implemented. Actual viewport behavior, device speech, age-appropriate usability, and classroom testing are unverified. |
| Technical exploration of AI (6) | **3–4 / 6** | Live text generation/grading code, retries, validation, fallbacks, and logs exist. Image provenance is not evidenced; audio is partial and mostly unlinked; live grading/current API availability was not verified. |
| Critical reflection (3) | **1–2 / 3** | Logs contain real attempt/error fields and audio successes/failures, but report notes have empty counters/TODOs, conflicting asset claims, and no documented native-speaker or teacher evaluation. |
| Presentation and coherence (6) | **2–3 / 6** | Styles and all 28 image paths are present, but UI TODO labels remain, a fallback can misrepresent the requested theme, and no final submission artifacts or browser verification were found. |
| **Total (20)** | **8.5–12.5 / 20** | Approximate range only; it is not a prediction of the instructor's mark. |

## B. Technical checks

| Area | Status | Evidence / conclusion |
|---|---|---|
| Secrets and `.env` | **VERIFIED with limits** | `.env` exists and has a non-empty `GEMINI_API_KEY` assignment (53 characters; its value is not reproduced here). `.gitignore` contains `.env`. A scan found no full key-shaped `AIza...` token. The code keeps the API key server-side and blocks `.env` from static serving. However, there is no `.git` directory, so `git status`, `git log`, `git diff --stat`, and Git's tracked/ignored status cannot be verified. Do not include `.env` in a submission. |
| Server syntax / startup | **Syntax VERIFIED; startup NOT VERIFIED** | `node --check server.js` and `node --check app.js` succeeded. Per instruction, `server.js` was not started. It uses Node built-ins and only listens when run as the main module; that is source inspection, not proof it starts in the target environment. |
| Gemini configuration | **Source VERIFIED; current API validity NOT VERIFIED** | [server.js](./server.js) configures exactly `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, a 20-second attempt timeout, up to three retries, and a 42-second budget. Logs include historical `gemini-3.8-flash` entries, but that model is not in the current configured list. The code has saved fallbacks; no live request was made. |
| AI-call evidence | **VERIFIED from log** | 23 records are all `/api/generate`; 2 end with AI source and 21 with fallback. Statuses include 3×503, 3×timeout, 1×400, 2×error, 8×200, and 6 records with no status. There are no `/api/grade` records in this log. These are historical records, not a live-service test. |
| Arabic words and UI strings | **PARTLY VERIFIED** | All 28 dataset letters, words, and letter names were compared with [PROJECT_BRIEF.md](./PROJECT_BRIEF.md): the sole data difference is `ثَعْلَب` instead of `ثَلْج`. Of the 14 Arabic values in `js/strings.js`, only `الكلمة`, `التحليل`, and `تركيبها` occur verbatim in the brief; the other 11 (`التالي`, `رجوع`, `استمع`, `مرة أخرى`, `الكلمة التالية`, `أحسنت!`, `حاول مرة أخرى`, `ضع الحرف في مكانه`, `اضغط على كل دائرة`, `انظر إلى الكلمة`, `لقد بنيت الكلمة`) are not specified there, so they cannot be confirmed against a canonical brief string. |
| Segment integrity | **VERIFIED** | Read-only reconstruction from every `segments` array produced the exact stored word for all 28 entries (0 mismatches). |
| Images | **VERIFIED** | There are 28 PNG files in `assets/img/`; all 28 image paths in `data/words.json` resolve. No broken image path was found. This verifies existence, not illustration quality or AI provenance. The home hero uses a CSS custom-element mascot rather than an `<img>`. |
| Audio inventory / integration | **VERIFIED inventory; behavior NOT VERIFIED** | Files found: words 4 WAV, letters 4 WAV, sounds 3 WAV, harakat 3 WAV, UI 0. The words file has only one non-null path each for word, letter, and sound audio; all 28 `audioHarakat` values are null, so the 3 harakat WAVs are not referenced by that metadata. Audio log: 14 successful and 18 failed records; 11 entries lack a provider field. Remaining files are absent: words/letters 05–28; sounds/harakat 04–28; all UI audio. Browser/device playback and pronunciation were not tested. |
| Test suite | **VERIFIED** | Explicitly ran the five `tests/*.test.js` files: **39 passed, 0 failed**. `node --check server.js` and `node --check app.js` also passed. A broad bare `node --test` additionally discovers browser-only root scripts (`audio-test.js`, `speech-test.js`, `test.js`) and fails those three in Node because `window`/`document` are unavailable; use the focused test files, not that broad invocation. |
| Layout / scrolling | **CSS VERIFIED; requested viewports NOT VERIFIED** | [styles.css](./styles.css) uses `100vh`/`100dvh`, a flex column, `min-height: 0`, clamped sizing, and responsive rules; the Teacher panel has internal scrolling. The requested viewport sizes cannot be certified without browser checks. Historical log entries claim earlier checks, but this assessment found no saved screenshots to verify those claims. |
| Accessibility | **PARTLY VERIFIED** | Focus-visible styles, reduced-motion rules, a harakat legend/second visual cue, and many 64px child controls exist. Some navigation/secondary controls are smaller; TODO accessible labels remain in [js/strings.js](./js/strings.js), [js/song-player.js](./js/song-player.js), and [js/caterpillar-game.js](./js/caterpillar-game.js). No assistive-technology or keyboard/browser audit was run. |
| Navigation and hashes | **Source VERIFIED; browser NOT VERIFIED** | [app.js](./app.js) routes the Teacher tab to `#teacher`, song tabs to their own hashes, and routes from the hash on reload/back navigation. A browser check was not performed. |
| Documentation quality | **PARTLY VERIFIED; needs reconciliation** | [AI_LOG.md](./AI_LOG.md) contains development prompts and issue notes, but includes an empty DEV-01 row and statements that audio files/logs were empty. Current assets/logs show 14 WAV files and 32 audio records. [RESULTS_PROMPTS.md](./RESULTS_PROMPTS.md) still has TODO counters, incomplete review evidence, and stale audio claims. The machine-readable logs preserve prompts/output/error fields, but there is no recorded grading-call evidence or user test. |
| Other files | **MISSING / cleanup candidate** | No PDF, slide deck, DOCX, video, or screenshot files were found in the workspace. An unreferenced root `test.mp3` exists and should be excluded or identified before packaging. `node_modules` is absent. |

## C. Submission readiness and demo

The deadline stated in [REPORT_BRIEF.md](./REPORT_BRIEF.md) is **25 November 2026** (the assessment date). The project does not currently contain a submission package.

**Moodle checklist, from `REPORT_BRIEF.md` section 6.3:**

- **Missing:** folder named with the author name.
- **Missing:** report PDF using the course template and verified IEEE references.
- **Missing:** presentation (the brief suggests 8–10 slides).
- **Missing:** demo video of at most 3 minutes, or a tested working prototype link.
- **Not verified:** a link tested in a private/incognito window.
- **Partly implemented, not runtime-verified:** saved fallback content.

The proposed demo path totals about three minutes: introduction (10s), caterpillar/harakat toggle (60s), quiz or matching (30s), live Teacher generation (50s), grading (15s), and wrap-up (15s). The app has code for these elements, but a successful end-to-end demo is **NOT VERIFIED**: the logged generation attempts mostly ended in fallback, the fallback content may not match the entered theme, grading has no logged live result, and device speech/layout were not checked.

**Do not put these in a public/Moodle package:** `.env` (contains a non-empty API-key assignment), `node_modules` (not present now; do not include if later installed), any log containing an actual key, and raw logs containing teacher prompts or answer text unless reviewed/sanitized. `tools/ai-calls-log.json` had no key-shaped token in the scan, but stores exact prompts/raw outputs; grade prompts can include a teacher-entered child's answer. Also omit the unexplained `test.mp3`.

## D. Top 10 fixes, ranked by estimated points gained per minute

These are rough prioritization estimates against the 20-point rubric, not guaranteed marks. Browser/device checks and review are manual.

| Rank | Estimated rubric points/minute (time) | Exact next steps |
|---:|---|---|
| 1 | **0.06–0.09 (10–15 min)** | Fix the misleading fallback: in Teacher mode, show that the saved lion example is unrelated to the requested theme, or use a theme-matched fallback. Verify the badge and note clearly distinguish AI output from fallback. |
| 2 | **0.04–0.06 (10–15 min)** | Replace all user-facing/accessibility `TODO` labels in `js/strings.js`, `js/song-player.js`, `js/caterpillar-game.js`, and `app.js`; keep labels localized/clear, then search the UI sources again for `TODO`. |
| 3 | **0.04–0.06 (10–20 min)** | Test and link the existing audio files: set metadata only for files verified to play, including the 3 harakat files, and confirm the shared playback module falls back when a path is null/missing. The current generator's full command is `node tools/generate-audio.js --provider edge`; first review its `--dry-run`, then generate only if ready to create files/log records. |
| 4 | **0.04–0.06 (10–20 min)** | Reconcile `AI_LOG.md`, `RESULTS_PROMPTS.md`, and `REPORT_BRIEF.md` with the current 14 WAV files and 32 audio-log records. Fill only counters that can be computed from the actual logs; preserve unknowns as TODO and record no unperformed review. |
| 5 | **0.03–0.05 (15–25 min)** | Run a browser smoke test at 1920×1080, 1366×768, 1280×720, 1024×768, and 768×1024. Check home, both songs, game, and Teacher; verify no page scroll/clipping, internal Teacher scrolling, active tab, and URL hash. Save the actual screenshots. |
| 6 | **0.03–0.05 (30–60 min)** | Produce the report PDF from the actual course template and the 8–10 slide presentation. Add only verified prompts/results, screenshots, and IEEE references that have been checked as real. |
| 7 | **0.03–0.05 (25–40 min)** | Record the planned demo path as a video no longer than 3 minutes. Use a known-good/fallback path if live Gemini is unreliable, and label fallback output honestly. |
| 8 | **0.02–0.04 (15–25 min)** | Run the application locally and verify `/api/health`, one normal generation, one grading request, and the saved-fallback path. Record exact outcomes and timings. Do not equate `hasKey: true` with a valid key or successful Gemini call. |
| 9 | **0.02–0.03 (20–40 min)** | Review the 28 Arabic words/diacritics and generated audio with a competent Arabic speaker; log corrections and pronunciation findings. Do not claim native review until it happens. |
| 10 | **0.02–0.03 (15–20 min)** | Create the Moodle folder with the required name; include source/prototype link or video, PDF, and presentation; exclude `.env`, dependencies, raw/private logs, and `test.mp3`; then test the submitted link privately and verify fallback behavior. |

## E. Broken or misleading in the current UI/project

1. **Fallback may look theme-specific when it is not.** The Teacher preview uses the submitted theme in its heading while the saved example can still be about a lion. `RESULTS_PROMPTS.md` acknowledges this mismatch.
2. **TODO accessibility labels remain.** Song/game buttons and harakat controls can expose TODO text to assistive technology; the app also displays TODO error copy if a page fails to load.
3. **Audio readiness is overstated if judged by folders alone.** Some WAVs exist, but most data paths are null and all `audioHarakat` fields are null; the app's file-first playback therefore cannot use most of those files through the word metadata.
4. **Documentation contradicts the present files.** Earlier notes say audio folders/log were empty, while the current workspace has 14 WAVs and 32 audio-log entries. The old entries should not be silently rewritten; add dated corrections/evidence.
5. **Current output quality is not certified.** The project log records an off-pedagogy live MC example and a user's report that generation worked, but the latest code's output has not been checked live or by a native speaker in this assessment.
6. **No actual screenshot evidence was found.** Screenshot names appear in documentation, but only the 28 asset PNGs exist in the workspace.
7. **Possible MP3 serving risk:** the static server maps WAV but not MP3, so MP3 is served as `application/octet-stream` with `nosniff`. The browser's actual media behavior is unverified; test Edge-generated MP3 playback through `server.js`.

## F. Do not claim in the report

- Do not claim the five target viewport layouts were verified in this assessment; no browser was opened.
- Do not claim the server starts, Gemini is currently available, the key is valid, or live grading works; syntax/tests are not live service checks.
- Do not claim all 28 words have pre-generated audio, that audio is reviewed, or that speech works on a target device.
- Do not claim the images were quality-reviewed or AI-generated based only on their existence.
- Do not claim children/teachers tested the app; the informal-test table is empty.
- Do not claim zero browser-console errors; no browser console was inspected.
- Do not claim the fallback adapts its content to every requested theme.
- Do not claim there is a completed PDF, presentation, demo video, hosted link, or tested Moodle package.
- Do not claim the app stores no learner-answer data: exact grading prompts are persisted in the AI-call log.
- Do not present historic user-reported model tests as an independent current API-documentation check.

## G. What to do in the next 60 minutes

1. **0–5 min:** keep `.env` out of the submission; confirm that no key is copied into logs, screenshots, or slides.
2. **5–20 min:** run the 39 focused tests and a local browser smoke test for the main navigation and Teacher/fallback paths. Capture only screenshots actually taken.
3. **20–30 min:** correct the visible fallback explanation and remove the most prominent TODO accessibility labels; rerun the focused tests.
4. **30–40 min:** verify which existing WAVs play and link only confirmed files; do not claim device speech or pronunciation quality without listening.
5. **40–50 min:** prepare and record the 3-minute demo using the stable path; avoid relying on a live generation call unless it has just succeeded.
6. **50–60 min:** assemble the Moodle folder, prioritizing the report PDF and slides from the course template; if either is not finished, list it as missing rather than implying it exists. Test any included link in a private window.

**Bottom line:** strong prototype foundations and passing focused tests, but submission readiness remains **NOT READY** until the browser/audio checks and required deliverables are complete and the documentation reflects current evidence.
