# Arabic 28 Words App — Merge Handoff

This document describes the app as it exists in this workspace so it can be
integrated into another application. It is an implementation handoff, not a
claim that every browser, voice, or deployment scenario has been verified.

## 1. Product and learning model

The app is a browser-based Arabic early-literacy tool for children aged 3–4,
built around 28 Arabic letters and one familiar word per letter. It follows an
analytic–synthetic sequence:

1. **Word:** show the Arabic word, its picture and letter name; speak the word.
2. **Analysis:** show the word in letter segments and fill the caterpillar's
   circles one at a time, pronouncing each segment.
3. **Synthesis:** shuffle the letter tiles and let the learner place them into
   the correct circles. Incorrect attempts receive gentle feedback; repeated
   errors can reveal a hint.

The two song screens provide a sequenced letter-and-word playback and a
code-built short/long harakat display. Teacher mode creates and previews
Arabic literacy activities. The child-facing app and all learning data remain
Arabic even when the interface is Portuguese or English.

## 2. Routes and screens

All primary screens share one document, `index.html`; navigation is managed by
the hash in `app.js`.

| Route | Screen and behavior |
|---|---|
| `#home` | Welcome, caterpillar mascot, links to the learning screens. |
| `#alphabet-song` | 28-item strip; select an item or play letter-name audio followed by the word audio, with previous/next and pause/resume controls. |
| `#vowels-song` | Current letter, two rows of six short/long syllables, letter strip, per-letter playback and play-all controls. |
| `#game` | Word, analysis and synthesis stages of the caterpillar game. The learner can select a word from the 28-word dataset. |
| `#teacher` | Teacher form, AI status, preview/review controls, activity player, harakat default and recent AI-call log. |
| `#ai-log` | In-page Teacher log target/toggle, not a separate app route. |
| `#letters-song` | Legacy alias rewritten to `#alphabet-song`. |

Navigation uses `history.pushState`/`replaceState`, handles browser history, and
selects the initial screen from the current hash. The Teacher log is loaded
inside Teacher mode rather than mounted as an independent page.

## 3. User-facing flows

### Child learning

- The home screen opens the songs or caterpillar game.
- The game loads `data/words.json` and `data/meanings.json`; the picker, active
  word, step and progress are managed by `CaterpillarGame`.
- Analysis has manual circle progression and an automatic mode that waits for
  segment playback to finish before advancing.
- Synthesis keeps tile order, selections, placements, attempts and completion
  in an explicit state object. Completing a word updates `completedWords` in
  local storage.
- Meanings are optional and only rendered on the word-learning stage and the
  two song screens. They are not rendered in Teacher quiz/recognition activities
  or the synthesis-answer task.
- Song sequencers retain their current index while moving between items. The
  harakat syllables are generated in code rather than stored as Arabic
  transliteration.

### Teacher authoring and play

1. Teacher enters a theme, resource type and (for multiple choice) an option
   count.
2. The browser requests a resource from `/api/generate`; progress is polled
   through `/api/progress`.
3. The server validates the model response and either returns accepted AI
   content or a saved fallback. The preview identifies the source and shows
   validation feedback.
4. Multiple-choice prompts can be accepted or regenerated individually before
   play. Other types can be played from the preview.
5. The open-answer player allows the teacher to enter the child's spoken
   response and calls `/api/grade`; client and server local graders provide
   fallback behavior.

Supported resource types:

- `multiple_choice`: first-letter or word-recognition questions; 2–5 options in
  the form, no more than two generated questions per resource.
- `fill_blank`: Arabic word, letter pieces, missing index and distractors.
- `matching`: 3–4 word/concept pairs; the player may use existing word images.
- `open_answer`: Arabic prompt and accepted example answers; teacher enters the
  child's answer.

## 4. Runtime architecture

### Browser

- Plain HTML, CSS and classic JavaScript; no front-end framework or declared
  package manifest is present.
- `index.html` loads locale dictionaries first, then the i18n/settings/content
  services and UI modules, and finally `app.js`, all as deferred scripts.
- The page requests Cairo from Google Fonts; `styles.css` falls back to Tahoma
  and then sans-serif if that external font is unavailable.
- Most browser modules are IIFEs that expose APIs on `window` (for example
  `GameI18n`, `GameSpeech`, `CaterpillarGame`, `SongPlayer`,
  `ArabicShaping` and `GameSfx`). Some pure modules also export CommonJS APIs
  so Node tests can import them.
- `app.js` defines the mascot custom element, handles route visibility and
  navigation, and mounts the game/song screens on demand.
- The browser fetches JSON and media using root-relative or document-relative
  URLs. A host app must preserve or rewrite these paths.

### Local Node server and AI boundary

- `server.js` uses Node built-ins (`http`, `fs`, `path`) and the runtime's
  `fetch`; it serves the static app and implements the JSON API.
- Running `node server.js` binds to `127.0.0.1` and uses port `3000` unless
  `PORT` is set. No server was started for this handoff.
- The Gemini API key is read server-side from the process environment or local
  `.env`; browser code does not call Gemini directly.
- The backend has its own request/response validation, retry and fallback
  handling. The static server serves only GET/HEAD requests, resolves files
  under the project root and blocks selected private paths.
- A production merge will need a deployment-compatible serverless/API proxy or
  backend route. The current localhost-only bind is not a production hosting
  configuration.

## 5. HTTP API contracts

All API responses are JSON. Generation and grading normally return HTTP 200
with a `source` of `ai` or `fallback`; invalid methods or request data can
return an error status.

| Endpoint | Method | Request / response purpose |
|---|---|---|
| `/api/health` | GET | Returns `ok`, `hasKey` and the selected model. Indicates server/key availability; it does not prove a live generation will succeed. |
| `/api/ai-ping` | GET | Makes a small live model request and returns `ok`, model, duration and optional error. |
| `/api/progress?id=…` | GET | Returns the current request status, model and attempt for a generation/grading request id. |
| `/api/generate` | POST | Body includes `theme`, `type`, `optionsCount`, optional `requestId`; regeneration can also include `replaceQuestionIndex`, `replaceQuestionKind` and `excludeWords`. Response includes `resource`, `source`, `outcome`, `validation`, and optional `reason`/`replacementIndex`. |
| `/api/grade` | POST | Body includes `question`, `expected` (string or non-empty string array), `answer`, optional `requestId`. Response includes `correct`, Arabic `feedback_ar`, `note_for_teacher`, `source`, `outcome` and `validation`. |
| `/api/log` | GET | Returns up to the 20 most recent AI call records, newest first. The log can contain prompts and generated content; treat it as data that may need review before sharing. |

Generation validates the resource type, theme and option count; request bodies
are limited to 64 KiB. Multiple-choice output is further checked for allowed
question kinds, Arabic text/diacritics, option counts, duplicate options and
the correct answer index. The index can be corrected locally when the matching
answer is unambiguous. Invalid results are retried/repaired or replaced by
fallback content.

Current model order in `server.js`:

1. `gemini-3.5-flash-lite`
2. `gemini-3.1-flash-lite`
3. `gemini-flash-lite-latest`

The backend uses a 20-second per-attempt timeout, a 42-second overall request
budget and bounded retries with 2/4/8-second backoff (plus small jitter) for
retryable failures. It records attempt status, prompt, output, validation and
outcome in `tools/ai-calls-log.json`, with secret redaction.

## 6. Data and content contracts

### `data/words.json`

The file contains 28 alphabetically ordered entries. Fields used across the
app include:

- `id`: numeric word id.
- `letter`, `letterName`: Arabic letter and Arabic name.
- `word`, `wordPlain`, `english`: diacritized Arabic word, unmarked Arabic word
  and English meaning.
- `segments`: objects with `base` plus `marks` array; each segment represents
  one base letter and its attached harakat.
- `image`: image path.
- `audioWord`, `audioLetter`, `audioSound`, `audioHarakat`: media paths or
  `null`.
- `chant`: currently a placeholder field.

Do not treat the English/Portuguese meanings or Arabic words as generated
content. Keep the 28 canonical Arabic records intact when merging.

### Meanings and fallbacks

- `data/meanings.json` contains `id`, `english` and `portuguese` for the same
  28 records. Portuguese translations still require native-speaker/user review.
- `data/fallback-resources.json` is the server-side saved activity fallback.
- `js/teacher-fallbacks.js` provides browser-side fallback copies when the
  server cannot be reached.
- `data/words.json` and `data/meanings.json` are fetched by the browser; ensure
  both are included in the merged app's public/static asset set.

### Current media inventory

At the time of this inventory:

- `assets/img/` contains 28 PNGs; all 28 image paths referenced by
  `data/words.json` exist.
- `assets/audio/` contains 14 WAV files: 4 word clips, 4 letter-name clips,
  3 letter-sound clips and 3 harakat clips.
- The first data record references one word, letter-name and sound clip;
  remaining corresponding fields are `null`. No `audioHarakat` field is
  referenced by a data record, even though three harakat WAV files exist.
- Missing/unreferenced clips use the speech fallback where supported. Chants
  are not populated in the word records.

## 7. Arabic shaping, direction and accessibility

- `js/arabic-shaping.js` segments Arabic by base letter and mark, verifies
  reconstruction, and uses zero-width joiners to preserve positional joining
  when a word is displayed as separate pieces.
- `harakat.css` colors each supported mark type; mark spans deliberately avoid
  font-metric changes. `js/legend.js` creates the reusable legend and
  interactive mark hints.
- `js/i18n.js` exposes `t(key, params)`, `setLanguage(lang)`,
  `getLanguage()` and `subscribe(callback)`. The UI dictionaries are
  `js/i18n/ar.js`, `js/i18n/pt.js` and `js/i18n/en.js`.
- The selector persists `uiLang`; on first visit it uses a Portuguese or
  English browser language when available, otherwise Arabic. It updates
  `<html lang>` and direction without reloading and announces changes through
  an `aria-live` region.
- Static text uses `data-i18n` and related attribute hooks; generated UI uses
  `GameI18n.t()` or the Teacher translation helper. The Teacher panel is
  Portuguese when the global UI language is Arabic.
- Arabic learning text, letter tiles, song syllables and legend samples need
  explicit Arabic language/direction attributes. The caterpillar's head and
  reading order remain fixed to Arabic.
- Header language buttons have `lang`, `aria-pressed`, a visible keyboard
  focus style and a 56px minimum height. Harakat, mute and meaning preferences
  are persistent.

### Arabic TODO translations

The following Arabic locale values are intentionally English TODO placeholders
for the owner to supply; no Arabic wording was invented:

`languageChanged`, `play`, `serverUrlLabel`, `pageLoadError`, `selectWord`,
`playLettersInOrder`, `playAllLetters`, `previousLetter`, `nextLetterAction`,
`pause`, `resume`, `playAllHarakat`, `playThisLetter`, `shortSyllables`,
`longSyllables`, `playSyllable`, `audioNotReady`, `teacherInitError`,
`chooseLetter`, `languageToggleAria`, `showMeaningSetting`, `imageAlt`,
`learningPictureAlt`, `autoAnalysis`.

These legacy values were already TODOs before the language work:
`muteLabel`, `unmuteLabel`, `legendLabel`, `legendShow`, `legendHide`.

## 8. Persistence and browser services

| localStorage key | Purpose |
|---|---|
| `uiLang` | Selected interface language (`ar`, `pt` or `en`). |
| `showMeaning` | Explicit meaning-setting choice; otherwise defaults according to UI language. |
| `harakatVisible` | Global show/hide setting for diacritics. |
| `soundMuted` | Global audio mute setting. |
| `completedWords` | Completed word ids for the caterpillar game. |
| `audioReview` | Manual audio-review statuses/notes used by the diagnostic page. |

The app uses browser `fetch`, local storage, `Audio`, `speechSynthesis`,
`SpeechSynthesisUtterance`, Web Audio, custom elements, and history/hash APIs.
Arabic speech prefers an Arabic voice; UI phrases use Arabic for Arabic UI,
`pt-PT` for Portuguese and `en-US` for English. A matching Portuguese/English
voice is required for spoken UI output; if unavailable, the UI phrase is
shown as text instead. Arabic words, letter names and letter sounds remain
Arabic regardless of interface language.

## 9. Important source map

| Path | Responsibility |
|---|---|
| `index.html` | Shared shell, navigation, language/harakat/mute/meaning controls, screen hosts, Teacher form and deferred script order. |
| `app.js` | Mascot custom element, hash routing, lazy game/song mounting, screen switching and load errors. |
| `styles.css`, `harakat.css` | Global layout, responsive screen styling, Arabic mark styles and shared components. |
| `js/i18n.js`, `js/i18n/*.js` | Locale dictionaries, translation API, persistence, HTML language/direction and live updates. |
| `js/strings.js` | Compatibility bridge for legacy game strings. |
| `js/game-state.js` | Pure caterpillar state transitions and tile placement logic. |
| `js/caterpillar-game.js` | Word picker, word/analysis/synthesis views, meaning display, progress, state persistence and audio calls. |
| `js/arabic-shaping.js` | Arabic segmentation, mark spans and connected rendering. |
| `js/settings.js`, `js/sfx.js` | Harakat preference, mute state and synthesized feedback sounds. |
| `js/speech.js` | Shared queued audio-file/TTS playback, language selection, voice handling and missing-file fallback. |
| `js/legend.js` | Reusable harakat legend and mark interaction. |
| `js/song-player.js` | Song sequencer, letter/song screens, syllable construction, playback and optional meanings. |
| `js/teacher.js` | Teacher form, API calls, progress, preview/review and four activity players. |
| `js/grader.js` | Browser AI-grade request wrapper and local Arabic-normalizing fallback grader. |
| `js/teacher-fallbacks.js`, `data/fallback-resources.json` | Client/server saved activity fallback content. |
| `server.js` | Static server, Gemini API proxy, validation, retries, fallbacks, progress and logging endpoints. |
| `data/words.json`, `data/meanings.json` | Canonical Arabic learning data and separate meaning translations. |
| `tools/build-segments.js` | Rebuilds/verifies word segment data. |
| `tools/generate-audio.js` | Optional manual Gemini/Edge audio generation; supports provider selection, a single word id, force and dry-run options; updates data and audio log. |
| `tools/ai-calls-log.json`, `tools/audio-log.json` | AI request and audio-generation logs; review before sharing or merging. |
| `tools/find-hardcoded-text.js` | Heuristic inventory of HTML/JS text candidates not routed through i18n. |
| `audio-test.html`, `js/audio-test.js` | Manual audio review UI; stores ratings/notes and can export review JSON. |
| `speech-test.html`, `js/speech-test.js` | Browser voice and speech diagnostics. |
| `test.html`, `test.js`, `test.css` | Manual word/segment/mark rendering checks. |

There is no root `package.json`, lockfile or npm script configuration in this
workspace. The project is currently organized around direct Node commands and
classic script tags.

## 10. Tests and verification entry points

The repository contains Node test suites for:

- game-state transitions;
- audio generation argument/content handling;
- i18n key completeness, non-empty translations, placeholder parity,
  legacy Arabic string preservation and meaning-data coverage;
- song sequencing;
- speech playback behavior;
- Teacher server validation, API behavior and fallbacks.

They are under `tests/`. The project uses Node's built-in test runner; there are
no npm scripts. Manual-only pages are separate from the main app and are not
automated browser tests.

For integration, test the host app's actual routes, Arabic direction and
shaping, UI language switching without state loss, meaning visibility
restrictions, audio fallback, Teacher offline fallback, API proxying and
local-storage isolation. Do not infer viewport or browser-voice compatibility
from source inspection alone.

## 11. Merge guidance and integration hazards

1. **Namespace routes.** The current app assumes ownership of hash routes such
   as `#game` and `#teacher`. Put it under a route prefix or adapt `app.js` to
   the host router.
2. **Scope CSS.** `styles.css` styles global `html`, `body`, page shells,
   headings and shared class names. Scope it beneath an app root or rename
   classes to avoid collisions.
3. **Coordinate locale and direction.** `GameI18n` mutates the document's
   root `lang` and `dir`. If the host has its own locale state, provide an
   adapter and avoid competing root direction changes. Preserve `lang="ar"`
   and `dir="rtl"` on Arabic content.
4. **Preserve classic-script dependency order or convert deliberately.**
   Modules rely on globals initialized by earlier deferred scripts. A bundler
   or ES-module conversion must replace these dependencies, not merely reorder
   tags.
5. **Namespace local storage.** The existing keys are generic and can collide
   with another app. Prefix them during integration and migrate any saved
   values deliberately.
6. **Keep the API same-origin or proxy it.** Front end uses `/api/...` paths.
   The host must route these to a backend with equivalent contracts; never
   expose the Gemini key in browser code.
7. **Preserve asset/data URLs.** Images, audio and JSON are referenced by
   relative project paths. Put them under the host's public root or introduce a
   base-URL mapping.
8. **Avoid duplicate audio owners.** `GameSpeech` queues and cancels media;
   coordinate it with the host's own audio service and screen teardown.
9. **Review prompts and logs.** AI logs can contain themes, prompts and model
   output. Decide retention, consent and export behavior before merging.
10. **Audit credentials before sharing.** The checked-in `.env.example` appears
    to contain a credential-like value rather than a safe placeholder. Its
    value is intentionally not reproduced here. Treat it as potentially
    exposed: replace it with a placeholder and rotate it if it is valid. The
    current `.gitignore` ignores `.env`, not `.env.example`; the static server's
    denylist blocks `.env` but does not match `.env.example`, so that sample file
    may be publicly served by this server.
11. **Namespace browser globals.** The custom element name
    `caterpillar-mascot` and APIs attached to `window` should not collide with
    the host app. Register the element once and wrap/rename globals as part of
    an ES-module conversion.
12. **Confirm deployment assumptions.** The current server binds to loopback;
    production hosting, remote access, TLS, rate limiting, authentication and
    persistent log storage require separate deployment decisions.

## 12. Known limitations and decisions to retain

- The 28 Portuguese meanings need owner/native-speaker review.
- Arabic TODO locale strings listed above need owner wording. Arabic UI will
  expose these placeholders until supplied.
- Only 14 WAV files are present, and most data audio fields are null. TTS is an
  important fallback, not proof of device voice quality.
- Three harakat WAV files exist but are not referenced in `words.json`.
- No `chant` audio/text is currently populated in the word records.
- Browser speech voices, audio output, final page-fit at target viewports and
  learning effectiveness need validation in the target browsers/devices.
- Teacher AI generation needs network access and a valid server-side
  credential; saved fallbacks support offline/unavailable cases.
- The UI language being global while Arabic learning content remains Arabic is
  intentional. The Teacher panel remains Portuguese when the UI is Arabic.
- The word list uses ثَعْلَب for ث, while `PROJECT_BRIEF.md` retains an older
  default example with ثَلْج. The implemented data is the source of truth for
  the current app.
