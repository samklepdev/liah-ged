const FOOTER_RE = /—\s*Page\s*\d+\s*$/;

/**
 * Lines that only ever appear inside an inline quiz dump, across the two
 * dump styles seen in these PDFs: math's clean "Q1. / a) ... (correct) /
 * Explanation:" style, and language-arts' noisy quiz-widget chrome dump.
 * Mirrors the FURNITURE allowlist approach in quiz-parser.ts.
 */
export function isQuizNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (FOOTER_RE.test(t)) return true; // a page break can land mid-quiz-block
  if (/^Q\d+\./.test(t)) return true;
  if (/^Practice Question \d+/.test(t)) return true;
  if (/^[a-fA-F]\)/.test(t)) return true; // option letters go up to f) on some entries
  if (/\(correct\)/i.test(t)) return true;
  // The math dump's "Explanation:" entries are their own <p>, colon directly
  // after the word (e.g. "Explanation: Answer: d) ..."). Requiring the colon
  // right there — not just "Explanation" as the first word — keeps this from
  // also catching a worked example's own concluding sentence, e.g.
  // "Explanation and Answer: To answer the question, let's follow...".
  if (/^Explanation:/i.test(t)) return true;

  const chromePhrases = [
    'Quiz Summary',
    'Quiz question',
    'Questions completed',
    'Quiz is loading',
    'sign in or sign up',
    'sign up to start the quiz',
    'Time limit:',
    'Correct Incorrect',
    'Earned Point',
    'Essay(s) Pending',
    'Categories Not categorized',
    'Show Question',
    'Review Answered',
    'Back to topic',
    'already completed the quiz',
    'Results Quiz complete',
    'Results are being recorded',
    'Questions answered correctly',
    'Time has elapsed',
    'point(s)',
  ];
  return chromePhrases.some((phrase) => t.includes(phrase));
}

/** Matches an embedded Thinkific quiz-widget paragraph's real question
 *  text, buried between its UI-chrome prefix ("...1 . Question Question
 *  N ") and trailer ("Correct Incorrect" / "Correct Incorrect Skip"). This
 *  specific widget template runs chrome and real content together on one
 *  line, which the line-level noise check in isQuizNoiseLine can't
 *  separate — it only tells a whole line is noisy, not which part of it. */
const QUIZ_WIDGET_QUESTION_RE =
  /\d+\s*\.\s*Question\s+Question\s+\d+\s+([\s\S]*?)\s*Correct\s+Incorrect(?:\s+Skip)?\s*$/i;

/** Pulls the real question text out of a quiz-widget paragraph that
 *  otherwise reads as pure noise to isQuizNoiseLine — e.g. a "Practice
 *  Question N" topic scraped as one run-on paragraph of Thinkific chrome
 *  with the actual passage/question/options embedded inside it. Returns
 *  null when the text doesn't match this widget's specific template (not
 *  every noisy paragraph is one of these — the clean "Q1./a)/Explanation:"
 *  quiz-dump style, for one, never matches). */
export function salvageQuizWidgetQuestion(text: string): string | null {
  const match = QUIZ_WIDGET_QUESTION_RE.exec(text);
  if (!match) return null;
  const salvaged = match[1]!.trim();
  return salvaged.length > 0 ? salvaged : null;
}

/**
 * Drops "Video: <title>" lead-in paragraphs, "(no text content — video or
 * interactive topic)" placeholders, and a bare "Watch the <thing>!"
 * call-to-action — all pure scraper artifacts, the last one being what's
 * left of a button whose link didn't survive the PDF export — and unwraps a
 * "Video Transcript(s) + <text>" or "Speech Transcript + <text>" label down
 * to just <text>, keeping the transcript itself since it's real lesson
 * content. A label can also carry its own title before the "+", e.g. "Video
 * Transcript: How To Find Facts In Text? + <text>" — that title is dropped
 * along with the label, since the topic heading already names the video.
 */
export function stripVideoReferences(text: string): string {
  return text
    .split('\n\n')
    .map((paragraph) => {
      const trimmed = paragraph.trim();
      const transcriptMatch = /^(?:video|speech)\s+transcripts?\s*(?::[^+]*)?\+\s*([\s\S]*)$/i.exec(
        trimmed,
      );
      if (transcriptMatch) return transcriptMatch[1]!.trim();
      if (/^video:\s*.+$/i.test(trimmed)) return '';
      if (/^\(no text content[^)]*\)$/i.test(trimmed)) return '';
      if (/^watch the .+!$/i.test(trimmed)) return '';
      return paragraph;
    })
    .filter((paragraph) => paragraph.trim().length > 0)
    .join('\n\n');
}

/** Drops paragraphs of closed-captions/subtitle-toggling instructions aimed
 *  at the video player's own UI chrome — not lesson content. */
export function stripCaptionInstructions(text: string): string {
  const noise = /sub-?titles?\/cc|auto-translate|closed captions?|settings gear icon|enable .*sub-?titles?\?/i;
  return text
    .split('\n\n')
    .filter((paragraph) => !noise.test(paragraph))
    .join('\n\n');
}

/** Drops a paragraph made up entirely of "■" glyphs — pdftohtml's fallback
 *  for an embedded image/icon it can't extract as text (a banner graphic,
 *  say), left behind as pure visual noise. A single "■" used inline as a
 *  bullet (e.g. "■ Check for understanding") or standing in for a dropped
 *  subscript/superscript glyph is left alone — only a paragraph of nothing
 *  else is unambiguously a placeholder rather than real content. */
export function stripImagePlaceholders(text: string): string {
  return text
    .split('\n\n')
    .filter((paragraph) => !/^■+$/.test(paragraph.trim()))
    .join('\n\n');
}

/** Fixes "■F" / "■C" back to "°F" / "°C" — pdftohtml drops the degree sign
 *  glyph right before a temperature unit letter and leaves "■" in its place.
 *  Restricted to this exact context (■ directly followed by F or C) so it
 *  doesn't touch an unrelated "■" standing in for some other dropped glyph,
 *  like the "2" in a "CO■" subscript. */
export function fixDegreeGlyphs(text: string): string {
  return text.replace(/■(?=[FC]\b)/g, '°');
}

/**
 * A "Source: <url>" line is normally a passage's own byline (e.g. "By
 * Jessica Hullinger / Adapted from the week.com", or "Source of Passage:
 * Newsla.Com" right before that passage's text) and is kept as real
 * content. But a handful of these are the orphaned credit line for an
 * image or diagram that didn't survive the PDF extraction — the image is
 * gone, the credit remains, floating mid-lesson with no article of its own
 * attached to it. Those are named explicitly here rather than matched by
 * pattern, since a "Source:" line's legitimacy can't be told apart from its
 * text alone — only from knowing there's no image behind it anymore.
 */
const ORPHANED_SOURCE_CREDITS = new Set(['Source: https://mimischeibe.com/']);

export function stripOrphanedSourceCredits(text: string): string {
  return text
    .split('\n\n')
    .filter((paragraph) => !ORPHANED_SOURCE_CREDITS.has(paragraph.trim()))
    .join('\n\n');
}

/**
 * Restores a paragraph break the PDF itself flattens out of a handful of
 * known passages — a video transcript rendered as one flattened paragraph
 * (its <br/>s are just display-line wraps, not blank-line breaks) even
 * though that same narrative appears earlier in the lesson as several proper
 * paragraphs; a worked multiple-choice example whose answer-by-answer
 * explanation runs straight into its last lettered option with nothing but
 * a space; a transcript's own embedded mini-headings ("World War 1",
 * "New borders bring new problems") that run straight into the sentence
 * that follows them, with no bold/italic markup or break of their own
 * surviving the PDF export; or a repeated "Which photo shows (N) <X>?"
 * question-and-answer unit that only gets its own paragraph for the first
 * repetition — purely by accident of a page break landing right after that
 * one question — leaving the other repetitions flattened together. None of
 * these can be detected generically —
 * there's no marker inside the flattened text that says "a paragraph (or
 * heading) ended here" — so, like ORPHANED_SOURCE_CREDITS, each known case
 * is named explicitly: the exact sentence (or heading-plus-sentence) that
 * starts a new paragraph everywhere else it appears in this PDF, or the
 * explanation's own opening sentence for the worked example. Each anchor is
 * only ever preceded by a mid-sentence space where the break is missing;
 * where it's already paragraph-initial (preceded by "\n\n"), the
 * replacement is a no-op.
 */
const KNOWN_PARAGRAPH_BREAK_ANCHORS = [
  'One of the explorers was a man named Christopher Columbus.',
  'In 1501–1502, another explorer named Amerigo Vespucci',
  'A is not the main idea because the paragraph',
  'The Progressive Era While segregation ruled in the South',
  'World War 1 Meanwhile, there were problems in the rest of the world.',
  'New borders bring new problems By late 1917, the Central Powers were losing the war.',
  'The civil rights movement A few important events started the civil rights movement.',
  'New civil rights laws On July 2, 1964, President Lyndon Johnson signed the Civil Rights Act.',
  'The two superpowers World War 2 had destroyed cities and land in Europe and Japan.',
  'The Cold War begins The two great nations began to compete for power in a long struggle known as the Cold War.',
  'The wars in Korea and Vietnam The United States and the Soviet Union took the Cold War to Asia.',
  'The end of the Cold War By the 1980s, many people were unhappy living under communism.',
  'From Nomads to Civilizations The earliest humans appeared between 2 and 4 million years ago.',
  'Mesopotamia Mesopotamia was also called the Fertile Crescent because the land was good for growing crops.',
  'Nomads A nomadic Tuareg herder leads cattle to water.',
  'Migrant workers Migrant workers in Europe and the United States are modern-day nomads.',
  'Immigrants Immigrants are migrants who move to live in another country.',
  'Refugees Some of you reading this came to the United States as refugees.',
  'Push and pull When talking about migration, people sometimes use the term push and pull.',
  'Which photo shows (2) migrant workers?',
  'Which photo shows (3) immigrants?',
  'That leaves (4) refugees.',
];

export function restoreKnownParagraphBreaks(text: string): string {
  return KNOWN_PARAGRAPH_BREAK_ANCHORS.reduce(
    (acc, anchor) => acc.replace(` ${anchor}`, `\n\n${anchor}`),
    text,
  );
}

/**
 * Fixes a handful of known spots where a spoken-transcript list of items ran
 * together with no punctuation at all — not just a missing paragraph break,
 * but no commas between the items either, since the transcript is recording
 * speech rather than a written, bulleted list. Each is named explicitly,
 * same as KNOWN_PARAGRAPH_BREAK_ANCHORS, since there's no structural way to
 * tell a run of unpunctuated proper nouns apart from ordinary prose.
 */
const KNOWN_TEXT_FIXES = new Map([
  [
    'Sumerians Akkadians Babylonians Assyrians After Mesopotamia,',
    'Sumerians, Akkadians, Babylonians, and Assyrians.\n\nAfter Mesopotamia,',
  ],
]);

export function applyKnownTextFixes(text: string): string {
  let result = text;
  for (const [broken, fixed] of KNOWN_TEXT_FIXES) {
    result = result.replace(broken, fixed);
  }
  return result;
}

const LESSON_META_RE = /^\s*\d+\s+topics?\s*·\s*\d+\s+quizzes?\s*$/i;
const CONTINUE_PROMPT_RE = /^Click [“"]Continue[”"].*$/i;

/** Joins wrapped lines into paragraphs and drops known page furniture. */
export function toParagraphs(text: string): string {
  const lines = text.split('\n').filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true; // blank lines mark paragraph breaks
    if (FOOTER_RE.test(trimmed)) return false;
    if (LESSON_META_RE.test(trimmed)) return false;
    if (CONTINUE_PROMPT_RE.test(trimmed)) return false;
    return true;
  });

  const paragraphs: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (current.length > 0) {
        paragraphs.push(current.join(' '));
        current = [];
      }
      continue;
    }
    current.push(trimmed);
  }
  if (current.length > 0) paragraphs.push(current.join(' '));

  return paragraphs.join('\n\n');
}

const STEP_RE = /\bStep\s+\d+:/g;

/**
 * A "Step N:" walkthrough is sometimes scraped as one run-on paragraph —
 * pdftohtml wraps its display lines with <br/> inside a single <p>, which
 * toParagraphs then flattens back into flowing prose, same as it would for
 * an ordinary wrapped sentence. Once a paragraph names two or more steps,
 * put each on its own paragraph break so it renders as a list instead of a
 * run-on sentence. Requiring 2+ matches avoids reformatting prose that
 * merely mentions "Step 1:" once.
 */
export function formatSteps(text: string): string {
  if ((text.match(STEP_RE) ?? []).length < 2) return text;
  return text.replace(/\s*(Step\s+\d+:)/g, '\n\n$1').replace(/^\n\n/, '');
}

const EXAMPLE_RE = /\bExample:/g;

/**
 * A tips list with a worked "Example:" after each tip is sometimes scraped
 * as one run-on paragraph, same root cause as formatSteps. Unlike "Step N:",
 * though, "Example:" also turns up legitimately inline within an
 * already-correct bullet paragraph (e.g. "• Obelus (÷): ... Example:
 * 12÷3=4"), where forcing a break would tear a bullet's own example off of
 * it. So this only acts within a single paragraph that already contains 2+
 * of its own "Example:" markers — a bullet item only ever has one — rather
 * than across the whole text the way formatSteps does.
 */
export function formatExamples(text: string): string {
  return text
    .split('\n\n')
    .map((paragraph) => {
      if ((paragraph.match(EXAMPLE_RE) ?? []).length < 2) return paragraph;
      return paragraph.replace(/\s*(Example:)/g, '\n\n$1').replace(/^\n\n/, '');
    })
    .join('\n\n');
}

// A capital letter after "Paragraph N" tells a heading ("Paragraph 1 There
// are...") apart from a sentence that merely refers to one ("purpose of
// Paragraph 2 is...", which continues in lowercase).
const PARAGRAPH_MARKER_RE = /\bParagraph\s+\d+\s+(?=[A-Z])/g;

/**
 * A worked example with multiple "Paragraph N <text>" sections — each
 * followed by its own "Suggestion: <prompt>" — is sometimes scraped as one
 * run-on paragraph, same root cause as formatSteps. Once a paragraph names
 * two or more of these sections, break it apart so each paragraph and its
 * suggestion render as their own block instead of a run-on sentence.
 */
export function formatNumberedParagraphs(text: string): string {
  if ((text.match(PARAGRAPH_MARKER_RE) ?? []).length < 2) return text;
  return text
    .replace(/\s*(Paragraph\s+\d+\s+)(?=[A-Z])/g, '\n\n$1')
    .replace(/\s*(Suggestion:)/g, '\n\n$1')
    .replace(/^\n\n/, '');
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];
const PAREN_OPTION_LETTERS = ['a', 'b', 'c', 'd', 'e'];

// Matches the label "Question:"/"QUESTION:" (capitalized, as these PDFs
// always write it when used as a stem marker) but deliberately not
// all-lowercase "question:" — that case only ever turns up as an ordinary
// word inside a sentence, e.g. "Answer this question: ...", where splitting
// before it would cut the sentence in half rather than separate a stem.
const QUESTION_LABEL_RE = /\bQUESTION\s*:|\bQuestion\s*:/;

/** Finds a run of lettered answer options starting at or after `fromIndex`,
 *  each one found strictly after the previous — never out of order, never
 *  skipping a letter. `markerFor` builds the per-letter marker regex (e.g.
 *  "A. " or "(a) "). Returns the start index of every option found, or null
 *  if fewer than the four required are present. */
function findOptionMarkers(
  text: string,
  fromIndex: number,
  letters: string[],
  markerFor: (letter: string) => RegExp,
): number[] | null {
  const positions: number[] = [];
  let searchFrom = fromIndex;
  for (const letter of letters) {
    const match = markerFor(letter).exec(text.slice(searchFrom));
    if (!match) break;
    positions.push(searchFrom + match.index);
    searchFrom += match.index + match[0].length;
  }
  return positions.length >= 4 ? positions : null;
}

/**
 * A multiple-choice "Question:" (any case, e.g. "QUESTION:", "Question:",
 * "QUESTION :") is sometimes scraped as one run-on paragraph with its
 * lettered options packed onto the same line — same root cause as
 * formatSteps: pdftohtml's <br/>-wrapped lines get flattened back into
 * flowing prose. Once a paragraph contains a question stem followed by a
 * run of lettered options (A./B./C./D.(/E.), or (a)/(b)/(c)/(d)(/(e))), put
 * the stem and each option on its own paragraph so they render as a list
 * instead of a run-on sentence. The reading passage leading up to the
 * question label is also split onto its own paragraph, separate from the
 * stem itself — some passages already have a break there and this is a
 * no-op for them, but others run the passage straight into the label with
 * nothing but a space. Follow-up prose after the last option is left
 * attached to it, since there's no structural marker for where that
 * explanation begins.
 */
function splitQuestionAndOptions(
  paragraph: string,
  letters: string[],
  markerFor: (letter: string) => RegExp,
): string {
  const questionMatch = QUESTION_LABEL_RE.exec(paragraph);
  if (!questionMatch) return paragraph;
  const firstOption = markerFor(letters[0]!).exec(paragraph.slice(questionMatch.index));
  if (!firstOption) return paragraph;
  const optionsStart = questionMatch.index + firstOption.index;
  const positions = findOptionMarkers(paragraph, optionsStart, letters, markerFor);
  if (!positions) return paragraph;

  const passage = paragraph.slice(0, questionMatch.index).trim();
  const stem = paragraph.slice(questionMatch.index, positions[0]!).trim();
  const options = positions.map((start, i) =>
    paragraph.slice(start, positions[i + 1] ?? paragraph.length).trim(),
  );
  return [passage, stem, ...options].filter((part) => part.length > 0).join('\n\n');
}

export function formatAnswerChoices(text: string): string {
  return text
    .split('\n\n')
    .map((paragraph) =>
      splitQuestionAndOptions(paragraph, OPTION_LETTERS, (letter) => new RegExp(`\\b${letter}\\.\\s`)),
    )
    .join('\n\n');
}

/** Same fix as formatAnswerChoices, for the other lettered-option style
 *  these PDFs use for true/false and statement-evaluation questions: "(a)
 *  ... (b) ... (c) ... (d)" instead of "A. B. C. D." */
export function formatParentheticalAnswerChoices(text: string): string {
  return text
    .split('\n\n')
    .map((paragraph) =>
      splitQuestionAndOptions(paragraph, PAREN_OPTION_LETTERS, (letter) => new RegExp(`\\(${letter}\\)\\s`)),
    )
    .join('\n\n');
}

const NUMBERED_ITEM_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Finds a strict run of "N. " item markers starting at 1, each one found
 *  strictly after the previous — never out of order, never skipping a
 *  number. Returns null if fewer than 3 are present. */
function findNumberedItemMarkers(text: string, fromIndex: number): number[] | null {
  const positions: number[] = [];
  let searchFrom = fromIndex;
  for (const n of NUMBERED_ITEM_NUMBERS) {
    const match = new RegExp(`\\b${n}\\.\\s`).exec(text.slice(searchFrom));
    if (!match) break;
    positions.push(searchFrom + match.index);
    searchFrom += match.index + match[0].length;
  }
  return positions.length >= 3 ? positions : null;
}

/**
 * A "fill in the blank" exercise's numbered sentences (1. ... 2. ... 3.
 * ...) is sometimes scraped as one run-on paragraph, same root cause as
 * formatSteps/formatAnswerChoices. Plain "N." numbering is too generic a
 * pattern to split on by itself — it also turns up in decimals, page
 * references, and ordinary prose — so this only acts within a paragraph
 * that names the exercise ("fill in the blank") and finds a strict run of
 * markers starting at 1.
 */
export function formatFillInTheBlankItems(text: string): string {
  return text
    .split('\n\n')
    .map((paragraph) => {
      if (!/fill in the blank/i.test(paragraph)) return paragraph;
      const firstMarker = /\b1\.\s/.exec(paragraph);
      if (!firstMarker) return paragraph;
      const positions = findNumberedItemMarkers(paragraph, firstMarker.index);
      if (!positions) return paragraph;

      const stem = paragraph.slice(0, positions[0]!).trim();
      const items = positions.map((start, i) =>
        paragraph.slice(start, positions[i + 1] ?? paragraph.length).trim(),
      );
      return [stem, ...items].join('\n\n');
    })
    .join('\n\n');
}

/** How far past a matched prompt to look for one of its own options, when
 *  deciding whether a prompt match is a genuine leaked quiz block. */
const LEAK_OPTION_WINDOW = 500;

/**
 * Throws if any lesson's extracted content still contains one of that
 * lesson's quiz questions — its prompt *and* at least one of its own
 * options, within a short distance of each other, both whitespace- and
 * case-normalized. Requiring an option too (not just the prompt) is what
 * tells a genuine leaked quiz block apart from a lesson's own intro
 * coincidentally restating one of its quiz questions verbatim as a learning
 * objective — e.g. a lesson's "In this lesson... you will learn... what is a
 * hypothesis?" preview line matches that lesson's "What is a hypothesis?"
 * quiz prompt exactly, with no quiz content anywhere nearby.
 */
export function assertNoLeakedQuestions(
  content: Map<string, string>,
  questionsByLesson: Map<string, Array<{ prompt: string; options: string[] }>>,
): void {
  const normalize = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase();

  for (const [lessonTitle, questions] of questionsByLesson) {
    const normalizedContent = normalize(content.get(lessonTitle) ?? '');

    for (const { prompt, options } of questions) {
      const normalizedPrompt = normalize(prompt);
      let searchFrom = 0;
      for (;;) {
        const matchIndex = normalizedContent.indexOf(normalizedPrompt, searchFrom);
        if (matchIndex === -1) break;

        const window = normalizedContent.slice(
          matchIndex,
          matchIndex + normalizedPrompt.length + LEAK_OPTION_WINDOW,
        );
        const hasNearbyOption = options.some((option) => window.includes(normalize(option)));
        if (hasNearbyOption) {
          throw new Error(
            `"${lessonTitle}" content still contains the question ` +
              `"${prompt.slice(0, 60)}…" and one of its options — a quiz block was not fully stripped.`,
          );
        }

        searchFrom = matchIndex + normalizedPrompt.length;
      }
    }
  }
}
