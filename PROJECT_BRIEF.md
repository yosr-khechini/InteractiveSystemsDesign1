# Project Brief: Arabic "28 Words" Learning Game for Ages 3-4

> Give this whole file to the coding model as the first message. Ask it to
> follow the **Build order** at the bottom, one step at a time, and to stop and
> show the result after each step.

---

## 1. What this is

A right-to-left (RTL) web app that teaches Arabic letters and words to children
aged **3-4**, using the Arabic **analytic-synthetic method**
(الطريقة التحليلية التركيبية). It is the Arabic version of the Portuguese
"Método das 28 Palavras": **28 Arabic letters, one key word per letter**.

It is also a university assignment (Design of Interactive Systems, Trabalho
Prático 1), so it has **two modes**:

- **Child mode:** a colourful, voice-guided game.
- **Teacher mode:** a teacher types a topic and an exercise type, and
  **generative AI** creates the resources and quiz questions.

The project is graded on: quality of interaction, technical exploration of
generative AI (text, image, audio, multimodal), critical reflection, and
presentation/coherence. The AI must do real generation work, not just decorate.

---

## 2. The teaching method (core of the child game)

Each word goes through these steps. The mascot is a **friendly caterpillar**
whose body is a row of circles, one circle per letter.

1. **الكلمة (the word):** show the picture and the word, and speak it aloud.
2. **التحليل (analysis):** the word splits into its letters. Circles fill one
   by one (2 to 4 circles, depending on the word) with a sound for each letter.
3. **تركيبها (synthesis):** the letters are scrambled, and the child drags them
   back into the circles in order. When correct, they visibly join into the
   full word.
4. **Vowel step (المد):** for the key letter, play with its sounds:
   بَ بُ بِ, then بَا بُو بِي.
5. **Chant:** a short rhythmic chant for each letter and word.

---

## 3. Hard design rules

### 3.1 Letters appear as written (positional forms)
The circles must show each letter **in the shape it has inside the word**, not
the isolated form. Example for **أَرْنَب**-type words: initial, medial and final
forms. Non-joining letters (ا أ د ذ ر ز و ء) look the same either way.

Implementation hint: when splitting a word into separate elements, the browser
renders each piece in its isolated form. Fix this with the zero-width joiner
(U+200D) before and/or after pieces so they keep their connected shape, or use
the Unicode Arabic Presentation Forms. Test every word visually. On the
rebuild step, pieces should join into the connected word.

### 3.2 Harakat (diacritics) as a separate coloured layer
- Letters in dark grey/black. Each type of haraka has its **own colour**.
- A **show/hide toggle** ("إظهار الحركات / إخفاء الحركات") applies to the whole
  UI: caterpillar, word, rebuild area. Available in both modes. The teacher
  sets the default for a lesson, and the child can still switch it.
- Colour must not be the only cue: make the marks slightly larger or bolder,
  and add a small legend.

Colour-blind-safe palette (Okabe-Ito):

| Mark | Name | Colour |
|---|---|---|
| ـَ | فتحة fatha | `#D55E00` (vermillion) |
| ـُ | ضمة damma | `#0072B2` (blue) |
| ـِ | كسرة kasra | `#009E73` (bluish green) |
| ـْ | سكون sukun | `#CC79A7` (reddish purple) |
| ـّ | شدة shadda | `#E69F00` (orange) |
| ـٌ ـً ـٍ | تنوين tanwin | `#56B4E9` (sky blue) |

Keep each haraka as a separate span attached to its letter, so each can be
coloured and hidden independently.

### 3.3 Age 3-4 rules
- Children cannot read or type. Use **spoken instructions**, not written ones.
- Very large touch targets, no timers, short sessions.
- Wrong answer: gentle "try again" with a friendly sound, **never a failure
  screen**. Correct answer: warm sound and animation.
- Few elements per screen, high contrast, rounded friendly shapes.

### 3.4 Content rules
- **No religious content** (no religious words, symbols or imagery) in the
  words, chants or illustrations.
- Use **standard letter names** (see section 4), not the non-standard ones from
  some songs.
- Do not copy lyrics from existing songs. Write **original chants**.

---

## 4. Content data

### 4.1 Letters, names and sounds

| Letter | Name | English sound |
|---|---|---|
| ا | ألف | A (as in "father") |
| ب | باء | B (as in "bat") |
| ت | تاء | T (as in "top") |
| ث | ثاء | TH (as in "think") |
| ج | جيم | J (as in "jump") |
| ح | حاء | breathy H (no English equivalent) |
| خ | خاء | KH (as in Scottish "loch") |
| د | دال | D (as in "door") |
| ذ | ذال | TH (as in "this") |
| ر | راء | rolled R |
| ز | زاي | Z (as in "zoo") |
| س | سين | S (as in "sun") |
| ش | شين | SH (as in "ship") |
| ص | صاد | emphatic S |
| ض | ضاد | emphatic D |
| ط | طاء | emphatic T |
| ظ | ظاء | emphatic TH |
| ع | عين | voiced throat constriction |
| غ | غين | GH (French R / gargle) |
| ف | فاء | F (as in "fan") |
| ق | قاف | deep K from the throat |
| ك | كاف | K (as in "kite") |
| ل | لام | L (as in "lamp") |
| م | ميم | M (as in "moon") |
| ن | نون | N (as in "name") |
| ه | هاء | H (as in "hat") |
| و | واو | W / OO |
| ي | ياء | Y / EE |

### 4.2 The 28 key words (default list, with full diacritics)

All words have 2 to 4 base letters, so the caterpillar needs **2 to 4 circles**.
**A native Arabic speaker must verify every diacritic before release.**

| Letter | Word | English |
|---|---|---|
| أ | أَسَد | lion |
| ب | بَطَّة | duck |
| ت | تَاج | crown |
| ث | ثَلْج | snow |
| ج | جَمَل | camel |
| ح | حِصَان | horse |
| خ | خُبْز | bread |
| د | دِيك | rooster |
| ذ | ذِئْب | wolf |
| ر | رَجُل | man |
| ز | زَهْرَة | flower |
| س | سَمَكَة | fish |
| ش | شَمْس | sun |
| ص | صَقْر | falcon |
| ض | ضِفْدَع | frog |
| ط | طِفْل | child |
| ظ | ظَرْف | envelope |
| ع | عِنَب | grapes |
| غ | غَابَة | forest |
| ف | فِيل | elephant |
| ق | قَمَر | moon |
| ك | كِتَاب | book |
| ل | لَحْم | meat |
| م | مَوْز | banana |
| ن | نَهْر | river |
| ه | هَرَم | pyramid |
| و | وَرْد | roses |
| ي | يَد | hand |

Store this as a JSON data file (not hard-coded in components). Suggested shape:

```json
{
  "letter": "ب",
  "letterName": "باء",
  "word": "بَطَّة",
  "wordPlain": "بطة",
  "english": "duck",
  "segments": ["ب", "ط", "ة"],
  "image": "assets/img/ba.png",
  "audioWord": "assets/audio/ba-word.mp3",
  "audioLetter": "assets/audio/ba-letter.mp3",
  "chant": "…"
}
```

The `segments` array should be generated by a script and then checked by eye.
Each segment keeps its own haraka. Handle shadda correctly (it belongs to the
letter it sits on and does not add a circle).

---

## 5. App structure

Navigation bar (RTL):

| Tab | Content |
|---|---|
| الرئيسية | Welcome screen with the caterpillar mascot |
| أنشودة الحروف | Alphabet chant: each letter and its word light up in sequence, with audio |
| أنشودة الحركات | Harakat chant: بَ بُ بِ, بَا بُو بِي for each letter, with the colour-coded marks |
| لعبة اليسروعة | The caterpillar game with the 28 words |
| وضع المعلم | Teacher mode (AI generation, quiz creation, harakat default) |

### 5.1 Games (all must exist)

| Type | Behaviour for ages 3-4 |
|---|---|
| Multiple choice, variable options | Spoken question, 2-3 large picture choices. Teacher can set 2-5. |
| Matching | Drag the word to its picture; also letter-to-picture. |
| Fill in / syllable joining | Drag the missing letter or piece into the caterpillar's empty circle. |
| Short open answer | The child can't type, so the child answers by voice or taps. The teacher can type the child's answer, which the AI grades. |
| Feedback | Simple right/wrong with warm sound and animation. |

---

## 6. Generative AI requirements (this is what gets graded)

Use **real generative AI** in at least three of: text, image, audio,
multimodal. Plan:

- **Text (live):** teacher enters a theme or word. The AI returns the letter
  breakdown, an explanation, a chant, and quiz questions as **strict JSON**
  (validate it before use).
- **Image:** child-friendly illustration per word (flat, bright, simple, no
  text in the image). Generate and save the 28 images, then review manually.
- **Audio:** Arabic text-to-speech for words, letters, instructions and
  chants. Use a TTS API if available, with the browser Web Speech API
  (`ar-SA`) as fallback.
- **Open-answer grading:** the AI checks a short answer and returns
  right/wrong plus friendly feedback.

Rules:
- **Never put an API key in the front end.** Use a small server-side function
  or proxy.
- **Always have a fallback.** If a live call fails, show saved example content
  so the demo never breaks.
- The 28 core words, images and chants are **pre-generated and human-reviewed**.
  Live AI is used in Teacher mode and for grading.
- AI Arabic output is often wrong (diacritics, letter joining, odd images).
  **Validate and flag it. Do not trust it blindly.**

### 6.1 Prompt log (important for the report)
Add a hidden "dev" page (or a console export) that records **every AI call**:
timestamp, model, task type, prompt, raw output, and whether it was accepted or
fixed. Make it exportable as JSON/Markdown. The report's Results section
requires the prompts and their outputs, and the Critical Discussion needs the
failures.

---

## 7. Tech guidance

- Prefer a simple stack: plain HTML/CSS/JS or a small React app. Keep it easy
  to host.
- `<html lang="ar" dir="rtl">`. Test RTL layout everywhere.
- Use an Arabic-friendly rounded font that supports diacritics (e.g. Cairo,
  Tajawal or Noto Naskh Arabic via Google Fonts). Check that the fonts do not
  break letter joining.
- Drag and drop must work on **touch screens** (tablet first). Use pointer
  events, not only mouse events.
- Responsive, tablet-first.
- Keep all text in one place (an i18n/strings file). The app UI is Arabic;
  teacher-mode labels may be Arabic with English or Portuguese hints.

---

## 8. Open decisions (defaults used above, change if needed)

- **كتاب vs كلب for ك:** كتاب chosen to avoid the cultural ambiguity around dogs.
- **لحم for ل:** hard to illustrate. Alternative: لَيْمُون (5 letters, too long
  for the caterpillar).
- **ث and و:** switched to ثَلْج and وَرْد (easy to draw, still 3 letters).
- **م:** مَوْز is a neutral replacement and was not on the user's source lists.

---

## 9. Build order (do one step at a time and show me each)

1. **Project skeleton:** RTL layout, nav bar, fonts, colour theme, the
   caterpillar mascot as a reusable component.
2. **Data file:** the 28 words, letter names, and generated `segments`. Add a
   test page that renders **all 28 words** to verify letter joining and
   diacritics.
3. **Harakat layer:** coloured marks, legend, and the show/hide toggle.
4. **Caterpillar game:** the الكلمة, التحليل and تركيبها steps, with drag and
   drop and feedback.
5. **Other game types:** multiple choice (variable options), matching,
   fill-in, and the open answer.
6. **Songs/chants pages:** the letter and harakat chants with highlighting.
7. **Audio:** TTS with fallback.
8. **Images:** generate and add the 28 illustrations.
9. **Teacher mode:** AI generation, JSON validation, fallback content, grading.
10. **Prompt log:** capture and export.
11. **Polish and test:** tablet touch test, colour-blind test, a full
    walkthrough, and a demo-video path of up to 3 minutes.

---

## 10. Deliverables (due 25 November 2026)

A folder named with the student's name, containing: the working prototype
(link or demo video up to 3 minutes), a PDF report (Introduction, Methodology,
Results with prompts and outputs, Critical Discussion, Conclusion and IEEE
references), and a presentation.

**Never claim something works unless you have tested it. If you are unsure
about Arabic spelling, diacritics or letter shapes, say so instead of guessing.**
