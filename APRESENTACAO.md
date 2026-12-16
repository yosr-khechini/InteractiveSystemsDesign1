# Arabic 28 Words — Project Presentation

## Slide 1 — Arabic 28 Words

### An interactive early-literacy experience for children aged 3–4

- An Arabic learning web app built around 28 letters and one familiar word per letter.
- Two connected experiences: child learning screens and a teacher authoring mode.
- Project: Interactive Systems Design — Practical Assignment 1.

---

## Slide 2 — The problem and the goal

- Young children need short, concrete and engaging ways to explore Arabic letters and words.
- Preparing suitable learning resources can require significant teacher effort.
- **Goal:** combine a structured literacy sequence, audio and interaction with AI-assisted resource creation for teachers.
- Arabic remains the learning language, even when the interface is displayed in Arabic, Portuguese or English.

---

## Slide 3 — The learning method

The app follows an analytic–synthetic sequence:

1. **Word:** see and hear the word with its picture.
2. **Analysis:** explore the word one letter segment at a time.
3. **Synthesis:** put the shuffled letter pieces back in order.
4. **Vowel practice:** explore short and long vowel syllables.

The caterpillar's circles represent the word's letter segments. Arabic letters are rendered in their connected positional forms.

---

## Slide 4 — What learners can do

- Explore the 28-word dataset in the caterpillar game.
- Listen to a word and its letter segments; analysis can play automatically or step by step.
- Rebuild a word by placing its letter tiles and receive gentle feedback and hints.
- Use the alphabet-song screen to navigate and play letter names and words.
- Explore short and long syllables on the harakat-song screen.
- Optionally show word meanings on learning screens.

---

## Slide 5 — Interface and interaction

- Switch the interface language live between Arabic, European Portuguese and English; Arabic learning content stays in Arabic.
- Toggle harakat visibility across the app; the marks are colour-coded and supported by a legend.
- Use large controls, spoken prompts and audio playback with browser speech fallback where audio files are unavailable.
- The game stores completed word IDs in browser local storage.
- Meanings are kept out of answer activities so they do not disclose the answer.

---

## Slide 6 — Teacher mode

The teacher enters a theme, selects an activity type and previews the generated resource.

Supported activity types:

- Multiple choice: first-letter or word recognition.
- Fill in the blank.
- Matching.
- Open answer: the teacher types the child's spoken answer for grading.

The teacher can review or regenerate multiple-choice questions before play. If AI generation is unavailable or rejected by validation, saved fallback resources are available.

---

## Slide 7 — How AI is used

```text
Teacher interface
      │ theme + activity request
      ▼
Node.js server ── validates requests and model output
      │
      ├── Gemini API: resource generation and answer grading
      └── Saved fallback resources when generation is unavailable
```

- The Gemini API key is read on the server, not called directly from browser code.
- The server checks resource types and response structure, records attempt outcomes, and can retry or use a fallback.
- GitHub Copilot (VS Code) was used during development.
- Browser speech synthesis and available audio files support playback; live model calls and pronunciation have not been verified for this presentation.

---

## Slide 8 — AI limits and human oversight

- Arabic output can have incorrect or missing diacritics, letter joining or unsuitable vocabulary; generated text needs review.
- Generated questions can be pedagogically unsuitable, so the app constrains and validates multiple-choice content.
- A model response can fail, time out or have an invalid format; retries and saved fallback activities reduce, but do not remove, this dependency.
- Speech quality and Arabic voice availability vary by browser and device.
- AI output is not pedagogically validated by itself: teachers remain responsible for reviewing resources.
- The project has 28 image files, but the available documentation does not confirm their generation provenance or a human review of every image.

---

## Slide 9 — Current limitations and responsibility

- Live Gemini generation/grading, production deployment and real-device voice behavior remain unverified.
- No child or teacher user testing is recorded in the project log.
- Only 14 WAV files were listed in the latest media inventory; remaining audio relies on available browser speech fallback.
- Some Arabic interface translations and Portuguese word meanings still need review.
- Before sharing publicly, the sample environment file and server deployment configuration need a security review.
- Avoid entering identifiable child information into prompts; review AI logs and generated content before sharing.

---

## Slide 10 — Future perspectives

- Test the learning flow with teachers and children, with appropriate consent and safeguards.
- Review Arabic spelling, diacritics, positional forms, translations, images and audio with qualified speakers and educators.
- Complete and evaluate the audio coverage, including Arabic pronunciation on target devices.
- Verify live AI behavior, fallback behavior and deployment security in the intended environment.
- Explore more words and vowel practice, teacher progress tools, dialect options and offline use.

### Take-away

The prototype brings Arabic word analysis, synthesis, songs and teacher-facing AI assistance into one experience. Its next step is careful human review and real-world evaluation—not assuming that generated content is correct.