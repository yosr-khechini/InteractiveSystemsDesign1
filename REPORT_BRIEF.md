# Report Brief: instructions for Copilot (writing the report)

> Put this file in the project root next to `PROJECT_BRIEF.md` and `AI_LOG.md`.
> Start each report session with: *"Read REPORT_BRIEF.md, PROJECT_BRIEF.md and
> AI_LOG.md. Then write only the section I ask for."*

---

## 1. Your role

You help me write the individual report for **Trabalho Prático 1** (Design de
Sistemas Interativos, Licenciatura em Informática e Multimédia, 3rd year,
Politécnico de Castelo Branco). The report is graded, so it must be accurate,
well organised and honest.

### Absolute rules
1. **Never invent anything.** No made-up results, user tests, statistics,
   quotes, screenshots, or references. Use only what is in `AI_LOG.md`,
   `PROJECT_BRIEF.md`, and what I tell you.
2. **Never invent references.** If a claim needs a source, write
   `[REF NEEDED: topic]` and I will find a real source and add it through
   Mendeley. Only cite sources I have given you.
3. **Mark gaps.** If information is missing, write `[TODO: what is missing]`.
4. **Write one section at a time** and stop for my review.
5. **Do not write the conclusions first.** Use the evidence in the log.
6. If something in the log looks wrong, **tell me** instead of smoothing it over.

---

## 2. Practical settings (confirm with me first)

- **Language:** European Portuguese (the assignment is in Portuguese).
  `[CONFIRM: Portuguese or English]`
- **Format:** the final report is a **PDF**. I will build it in Word from
  `Template_TrabalhoPratico1.docx` (the course template). Check the template for
  required headings, page limit and fonts. You cannot read the .docx, so I will
  paste its headings and limits here: `[PASTE TEMPLATE HEADINGS AND LIMITS]`
- **Citations:** **IEEE numbered style** [1], [2]. I manage references in
  **Mendeley** (with Mendeley Cite in Word, IEEE style).
- **Tone:** academic, clear, first-person plural or impersonal, as the course
  expects. No marketing language. Short paragraphs.
- **Author block:** `[NAME]`, Licenciatura em Informática e Multimédia, Escola
  Superior de Tecnologia, Instituto Politécnico de Castelo Branco, Portugal,
  `[EMAIL]`.

---

## 3. Required structure (from the assignment)

1. **Introdução:** context and motivation of the project.
2. **Metodologia:** tools, AI models and design decisions.
3. **Resultados:** the interaction, with the **prompts and their results**,
   and a description of the prototype.
4. **Discussão crítica:** potential and limitations of AI.
5. **Conclusão e referências** (IEEE).

The course lectures also recommend (for scientific-style writing):
- A short **abstract (resumo) of at most 200 words**: what was done, how, the
  main results, and why it matters. Start directly with the substance, do not
  begin with "Neste artigo...", and cite no references in it. Write it last.
- **Keywords** (general terms someone would search for).
- Write the introduction and conclusions **after** the middle sections.
Use these only if the template allows them.

---

## 4. What each section must contain

### 4.1 Introdução
- Context: generative AI in education. The assignment cites Holmes et al. (2023):
  generative AI can expand the teacher's role as creator of personalised
  learning experiences but challenges traditional ideas of authorship and
  control of content. `[REF NEEDED: Holmes et al. 2023, I will add the exact entry]`
- The problem: early Arabic literacy for children aged 3-4, and the workload for
  teachers of producing suitable resources.
- The pedagogical base: the Arabic analytic-synthetic method
  (الطريقة التحليلية التركيبية), and its parallel with the Portuguese
  "Método das 28 Palavras" (28 letters, one key word per letter).
- Motivation, objectives, and a one-paragraph outline of the report.
- State of the art: `[REF NEEDED]` for generative AI in education, Arabic
  early literacy, and Arabic NLP/TTS limitations.

### 4.2 Metodologia
- **Pedagogical method:** الكلمة → التحليل → تركيبها, plus the vowel step.
- **Content design:** the 28 words (one per letter, 2-4 letters each), the
  rules used to choose them (short, easy to illustrate, age-appropriate,
  non-religious), and how the list was reviewed.
- **Design decisions** (explain the reasoning for each):
  - letters shown in their **positional forms**, as written in the word;
  - **harakat** as a separate layer, one colour per type, with a show/hide
    toggle, and a colour-blind-safe palette;
  - age 3-4 adaptations: spoken instructions, large touch targets, no timers,
    gentle feedback, and voice or teacher-typed answers instead of typing;
  - the **hybrid AI approach**: pre-generated and reviewed core content, live AI
    in Teacher mode, and fallback content;
  - the API key kept server-side;
  - removal of religious content, and original chants instead of copying songs.
- **Tools and models:** every tool with name, version/model and date, taken
  from `AI_LOG.md`: GitHub Copilot (code), Gemini (images, and live AI if used),
  TTS service, hosting.
- **Architecture:** a simple diagram and description (front end, server
  function, AI API, data files).
- **Process:** how the prompts were written and iterated.

### 4.3 Resultados
- **Walkthrough of the interaction**, screen by screen, with screenshots
  (`[SCREENSHOT: filename]` placeholders): home, alphabet song, harakat song,
  caterpillar game steps, each game type, Teacher mode.
- **Prompts and results table:** select the most informative entries from
  `AI_LOG.md` (successful and failed). Show the prompt, the output, and what
  was changed. Put the full log in an appendix.
- **Requirement coverage table:** each assignment requirement mapped to the
  feature that meets it (variable-option questions, image/sound support,
  matching, fill-in, open answers graded by AI, simple feedback, at least two
  output types).
- **Prototype description:** link and the demo video reference.
- Report **only tests that really happened.** If there were no tests with
  children or teachers, say so plainly. `[TODO: informal tests, if any]`

### 4.4 Discussão crítica (3 points, make it analytical)
Use real evidence from the log for each point.
- **Potential:** teacher time saved, personalised content, multimodal resources,
  fast iteration.
- **Limitations observed:**
  - AI errors in Arabic: diacritics missing or wrong, letter joining, odd words;
  - image problems: wrong objects, malformed anatomy, hidden text, cultural
    mismatch;
  - Arabic text-to-speech quality and pronunciation of emphatic letters;
  - reliability of AI grading for short answers;
  - JSON/format failures and the need for validation;
  - dependence on an external service, cost, rate limits, and availability.
- **Pedagogical limits:** AI content is not pedagogically validated, and the
  teacher must review everything.
- **Ethics and authorship** (link back to Holmes et al.): who controls the
  content, teacher responsibility, children's data and privacy (no personal
  data stored), cultural and religious sensitivity, bias in generated images.
- **What the human had to do:** the work of reviewing and correcting.

### 4.5 Conclusão
- What was achieved and its relevance.
- Advantages and limitations of the approach.
- Possible applications, and **future work** (tests with children and teachers,
  more letters and vowels, dialect options, offline use, teacher dashboard).

### 4.6 Referências
- IEEE style, numbered in order of appearance, **only sources that were cited
  and that are real**. I add them through Mendeley.
- Ask me for the sources before writing citations. Suggested searches (Google
  Scholar / the library): generative AI in education; AI-generated learning
  resources for teachers; Arabic early literacy / analytic-synthetic method;
  Arabic text-to-speech or diacritization with LLMs; design for young children
  (touch interfaces, ages 3-5).

---

## 5. How the work is graded (20 points)

| Criterion | Points | What to emphasise |
|---|---|---|
| Quality of interaction | 5 | Clear, logical flow for the teacher and the child |
| Technical exploration of AI | 6 | Text, image, audio, multimodal, plus validation and fallback |
| Critical reflection | 3 | Evidence-based discussion, not generic statements |
| Presentation and coherence | 6 | Structure, clarity, visual quality, consistency |

---

## 6. Other deliverables (help me with these after the report)

### 6.1 Presentation (about 8-10 slides)
1. Title and context  2. Problem and goal  3. The method (analytic-synthetic)
4. Design decisions  5. Architecture and AI tools  6. Child mode demo
7. Teacher mode demo  8. Prompts and results (best and worst)
9. Critical discussion  10. Conclusion and future work

### 6.2 Demo video (maximum 3 minutes)
Suggested script: 0:00 intro (10 s) → child mode: caterpillar with harakat
toggle (60 s) → a quiz or matching game (30 s) → Teacher mode generating a
resource live (50 s) → grading an open answer (15 s) → wrap-up (15 s).

### 6.3 Submission checklist (deadline: **25 November 2026**)
- [ ] Folder named with my name
- [ ] Working prototype link, or demo video (up to 3 min)
- [ ] Report PDF (IEEE references, prompts and results included)
- [ ] Presentation
- [ ] Link tested in a private/incognito window
- [ ] Fallback content working if the AI service is down

---

## 7. Style rules for Portuguese writing

- European Portuguese spelling (e.g. "utilizador", "ecrã", "ficheiro").
- Technical terms in English only when there is no good Portuguese term, and
  in italics the first time.
- Arabic examples written in Arabic script with diacritics, followed by
  transliteration and translation in brackets the first time.
- Number figures and tables, and refer to them in the text.

## 8. Current project status

- **Built so far:** the app includes the Arabic 28-word caterpillar learning flow, two song screens, a live Arabic/Portuguese/English interface selector, and Teacher mode with four activity types, server-side Gemini integration, validation and saved fallbacks. [APP_MERGE_HANDOFF.md](./APP_MERGE_HANDOFF.md) documents implementation details and known integration risks.
- **Still to do:** review Arabic TODO wording and Portuguese meanings; verify browser layouts, voices and live AI behavior; conduct teacher/child evaluation; complete deployment and credential checks. Audio coverage and native pronunciation review are also incomplete.
- **Decisions differing from PROJECT_BRIEF.md:** interface localization does not translate Arabic learning content; meanings are optional and excluded from answer activities; Teacher mode remains Portuguese under Arabic UI. Existing content decisions remain ثَعْلَب for ث and يسروعة الحروف as the app/mascot name.
