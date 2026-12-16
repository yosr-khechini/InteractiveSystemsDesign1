(function (root) {
  root.TeacherFallbackResources = {
    multiple_choice: {
      explanation_ar: "اِسْتَمِعْ إِلَى السُّؤَالِ، ثُمَّ اِخْتَرِ الإِجَابَةَ.",
      questions: [
        {
          kind: "first_letter",
          word: "أَسَد",
          prompt_ar: "مَا الحَرْفُ الأَوَّلُ فِي كَلِمَةِ أَسَد؟",
          options: ["أَ", "بَ", "تَ", "ثَ", "جَ"],
          correctIndex: 0,
        },
      ],
    },
    fill_blank: {
      word: "أَسَد",
      letters: ["أَ", "سَ", "د"],
      missingIndex: 1,
      distractors: ["بَ", "مَ"],
    },
    matching: {
      pairs: [
        { word_ar: "أَسَد", concept: "حَيَوَانٌ" },
        { word_ar: "شَمْس", concept: "سَمَاءٌ" },
        { word_ar: "سَمَكَة", concept: "بَحْرٌ" },
        { word_ar: "زَهْرَة", concept: "نَبَاتٌ" },
      ],
    },
    open_answer: {
      prompt_ar: "مَا اسْمُ هٰذَا الحَيَوَانِ؟",
      acceptedExamples: ["أَسَد", "لَيْث"],
    },
  };
})(window);
