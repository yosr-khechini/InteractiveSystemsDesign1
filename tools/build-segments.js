const fs = require("node:fs");
const path = require("node:path");
const { getSegments } = require("../js/arabic-shaping.js");

const words = [
  ["أ", "ألف", "أَسَد", "lion", "01-alif-asad"],
  ["ب", "باء", "بَطَّة", "duck", "02-ba-batta"],
  ["ت", "تاء", "تَاج", "crown", "03-ta-taj"],
  ["ث", "ثاء", "ثَعْلَب", "fox", "04-tha-thalab"],
  ["ج", "جيم", "جَمَل", "camel", "05-jim-jamal"],
  ["ح", "حاء", "حِصَان", "horse", "06-ha-hisan"],
  ["خ", "خاء", "خُبْز", "bread", "07-kha-khubz"],
  ["د", "دال", "دِيك", "rooster", "08-dal-dik"],
  ["ذ", "ذال", "ذِئْب", "wolf", "09-dhal-dhib"],
  ["ر", "راء", "رَجُل", "man", "10-ra-rajul"],
  ["ز", "زاي", "زَهْرَة", "flower", "11-zay-zahra"],
  ["س", "سين", "سَمَكَة", "fish", "12-sin-samaka"],
  ["ش", "شين", "شَمْس", "sun", "13-shin-shams"],
  ["ص", "صاد", "صَقْر", "falcon", "14-sad-saqr"],
  ["ض", "ضاد", "ضِفْدَع", "frog", "15-dad-difda"],
  ["ط", "طاء", "طِفْل", "child", "16-ta-tifl"],
  ["ظ", "ظاء", "ظَرْف", "envelope", "17-dha-zarf"],
  ["ع", "عين", "عِنَب", "grapes", "18-ayn-inab"],
  ["غ", "غين", "غَابَة", "forest", "19-ghayn-gaba"],
  ["ف", "فاء", "فِيل", "elephant", "20-fa-fil"],
  ["ق", "قاف", "قَمَر", "moon", "21-qaf-qamar"],
  ["ك", "كاف", "كِتَاب", "book", "22-kaf-kitab"],
  ["ل", "لام", "لَحْم", "meat", "23-lam-lahm"],
  ["م", "ميم", "مَوْز", "banana", "24-mim-mawz"],
  ["ن", "نون", "نَهْر", "river", "25-nun-nahr"],
  ["ه", "هاء", "هَرَم", "pyramid", "26-ha-haram"],
  ["و", "واو", "وَرْد", "roses", "27-waw-ward"],
  ["ي", "ياء", "يَد", "hand", "28-ya-yad"],
];

const HARAKAT_PATTERN = /[\u064B-\u0652]/gu;

if (words.length !== 28) {
  throw new Error(`Expected 28 word definitions, received ${words.length}.`);
}

const entries = words.map(([letter, letterName, word, english, imageName], index) => {
  const segments = getSegments(word);
  const reconstructedWord = segments
    .map(({ base, marks }) => base + marks.join(""))
    .join("");

  if (reconstructedWord !== word) {
    throw new Error(`Segment validation failed for ${word}.`);
  }
  if (segments.length < 2 || segments.length > 4) {
    throw new Error(`${word} has ${segments.length} base letters; expected 2-4.`);
  }

  return {
    id: index + 1,
    letter,
    letterName,
    word,
    wordPlain: word.replace(HARAKAT_PATTERN, ""),
    english,
    segments,
    image: `assets/img/${imageName}.png`,
    audioWord: null,
    audioLetter: null,
    chant: null,
  };
});

const outputPath = path.resolve(__dirname, "..", "data", "words.json");
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(entries, null, 2)}\n`, "utf8");
console.log(`Generated ${entries.length} validated entries at ${outputPath}`);
