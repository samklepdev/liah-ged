import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isQuizNoiseLine,
  salvageQuizWidgetQuestion,
  toParagraphs,
  stripVideoReferences,
  stripCaptionInstructions,
  stripImagePlaceholders,
  stripOrphanedSourceCredits,
  assertNoLeakedQuestions,
  formatSteps,
  formatNumberedParagraphs,
  formatAnswerChoices,
  formatFillInTheBlankItems,
} from './ged-content.ts';

test('isQuizNoiseLine recognizes the clean Q1./a)/Explanation: dump style', () => {
  assert.ok(isQuizNoiseLine('Q1. What is this?'));
  assert.ok(isQuizNoiseLine('b) two (correct)'));
  assert.ok(isQuizNoiseLine('Explanation: because.'));
  assert.ok(!isQuizNoiseLine('A useful tip.'));
});

test('isQuizNoiseLine recognizes the noisy widget-chrome dump style', () => {
  assert.ok(isQuizNoiseLine('Time limit: 0 Quiz Summary 0 of 1 Questions completed'));
  assert.ok(isQuizNoiseLine('You must sign in or sign up to start the quiz. Quiz is loading…'));
  assert.ok(!isQuizNoiseLine('Vocabulary review'));
});

test('salvageQuizWidgetQuestion pulls the real question out of the widget-chrome template', () => {
  const text =
    'Time limit: 0 Quiz Summary 0 of 1 Questions completed. Continue Show Question 1 Review Answered ' +
    'Correct Incorrect Question 1 / 1 Question 1 of 1 1 . Question Question 1 Read the passage. ' +
    'What does the word mean? a) One b) Two Correct Incorrect Skip';
  assert.equal(
    salvageQuizWidgetQuestion(text),
    'Read the passage. What does the word mean? a) One b) Two',
  );
});

test('salvageQuizWidgetQuestion returns null when the text does not match the widget template', () => {
  assert.equal(salvageQuizWidgetQuestion('Q1. What is this? a) one b) two (correct)'), null);
  assert.equal(salvageQuizWidgetQuestion('Just a plain sentence.'), null);
});

test('formatSteps breaks a run-on "Step N:" walkthrough into its own paragraph per step', () => {
  const input =
    'You will learn the basics. Step 1: Read the text Step 2: Read the question Step 3: Choose an answer';
  assert.equal(
    formatSteps(input),
    'You will learn the basics.\n\nStep 1: Read the text\n\nStep 2: Read the question\n\nStep 3: Choose an answer',
  );
});

test('formatSteps leaves text with fewer than two "Step N:" markers untouched', () => {
  assert.equal(formatSteps('Step 1: just one step, no list here.'), 'Step 1: just one step, no list here.');
  assert.equal(formatSteps('No steps mentioned at all.'), 'No steps mentioned at all.');
});

test('formatSteps normalizes a walkthrough that already has inconsistent spacing', () => {
  const input = 'Intro text Step 1: first\n\nStep 2: second Step 3: third';
  assert.equal(formatSteps(input), 'Intro text\n\nStep 1: first\n\nStep 2: second\n\nStep 3: third');
});

test('formatNumberedParagraphs breaks a run-on worked example into its sections', () => {
  const input =
    'Read the paragraph below. Paragraph 1 There are many theories. Suggestion: Write it down. ' +
    'Paragraph 2 The plates move. Suggestion: Write it down.';
  assert.equal(
    formatNumberedParagraphs(input),
    'Read the paragraph below.\n\nParagraph 1 There are many theories.\n\nSuggestion: Write it down.\n\n' +
      'Paragraph 2 The plates move.\n\nSuggestion: Write it down.',
  );
});

test('formatNumberedParagraphs leaves a plain reference to "Paragraph N" alone', () => {
  const text = 'The best description of the purpose of Paragraph 2 is: it introduces the topic.';
  assert.equal(formatNumberedParagraphs(text), text);
});

test('formatNumberedParagraphs leaves text with only one "Paragraph N" heading untouched', () => {
  const text = 'Paragraph 1 There are many theories about this.';
  assert.equal(formatNumberedParagraphs(text), text);
});

test('formatAnswerChoices separates a run-on QUESTION stem from its lettered options', () => {
  const input =
    'QUESTION : After reading the passage, how would you describe Mrs. Jones? A. Honest and gentle ' +
    'B. Domineering but scornful C. Tough but compassionate D. Generous but reserved';
  assert.equal(
    formatAnswerChoices(input),
    'QUESTION : After reading the passage, how would you describe Mrs. Jones?\n\n' +
      'A. Honest and gentle\n\nB. Domineering but scornful\n\nC. Tough but compassionate\n\n' +
      'D. Generous but reserved',
  );
});

test('formatAnswerChoices handles a fifth option and leaves surrounding paragraphs alone', () => {
  const input = [
    'The passage above describes a tax change.',
    'QUESTION : Why could this have happened? A. People avoided the tax. B. People got another job. ' +
      'C. People bought less. D. Revenue from other sources fell. E. People switched counties.',
    'Think about each option carefully before choosing.',
  ].join('\n\n');
  assert.equal(
    formatAnswerChoices(input),
    [
      'The passage above describes a tax change.',
      'QUESTION : Why could this have happened?',
      'A. People avoided the tax.',
      'B. People got another job.',
      'C. People bought less.',
      'D. Revenue from other sources fell.',
      'E. People switched counties.',
      'Think about each option carefully before choosing.',
    ].join('\n\n'),
  );
});

test('formatAnswerChoices leaves a QUESTION with no lettered options untouched', () => {
  const text = 'QUESTION: What does the word revenues mean in the above text?';
  assert.equal(formatAnswerChoices(text), text);
});

test('formatAnswerChoices leaves text with fewer than four options untouched', () => {
  const text = 'QUESTION: Pick one. A. First B. Second C. Third';
  assert.equal(formatAnswerChoices(text), text);
});

test('formatFillInTheBlankItems separates a run-on numbered exercise into its items', () => {
  const input =
    'For each sentence, fill in the blank with either is or are . ' +
    '1. Red Rocks ________ their favorite concert venue in Colorado. ' +
    '2. Julio, as well as the rest of the band, ________ excited. ' +
    '3. Two members of the band ________ still back at the hotel.';
  assert.equal(
    formatFillInTheBlankItems(input),
    'For each sentence, fill in the blank with either is or are .\n\n' +
      '1. Red Rocks ________ their favorite concert venue in Colorado.\n\n' +
      '2. Julio, as well as the rest of the band, ________ excited.\n\n' +
      '3. Two members of the band ________ still back at the hotel.',
  );
});

test('formatFillInTheBlankItems leaves a numbered list with no "fill in the blank" anchor alone', () => {
  const text = '1. Because the days are longer there is less crime. 2. Driving home is safer. 3. Saves electricity.';
  assert.equal(formatFillInTheBlankItems(text), text);
});

test('formatFillInTheBlankItems leaves fewer than three numbered items untouched', () => {
  const text = 'Fill in the blank: 1. First one. 2. Second one.';
  assert.equal(formatFillInTheBlankItems(text), text);
});

test('toParagraphs joins wrapped lines and drops page footers', () => {
  const text = [
    'This sentence',
    'wraps across lines.',
    '',
    'GED® Math: Prepare for the exam — Page 4',
    '',
    'Second paragraph.',
  ].join('\n');

  assert.equal(toParagraphs(text), 'This sentence wraps across lines.\n\nSecond paragraph.');
});

test('stripVideoReferences drops a standalone video lead-in paragraph', () => {
  const text = 'Real content here.\n\nVideo: Context Clues\n\nMore real content.';
  assert.equal(stripVideoReferences(text), 'Real content here.\n\nMore real content.');
});

test('stripVideoReferences drops the no-text-content placeholder', () => {
  const text = 'Real content here.\n\n(no text content — video or interactive topic)\n\nMore content.';
  assert.equal(stripVideoReferences(text), 'Real content here.\n\nMore content.');
});

test('stripVideoReferences unwraps a transcript label, keeping the transcript text', () => {
  const text = 'Video Transcript + Now, let’s take a look at a short story.';
  assert.equal(stripVideoReferences(text), 'Now, let’s take a look at a short story.');
});

test('stripVideoReferences drops a bare "Watch the X!" call-to-action with no link', () => {
  const text = 'Yes, we can.\n\nWatch the Speech!';
  assert.equal(stripVideoReferences(text), 'Yes, we can.');
});

test('stripVideoReferences leaves unrelated content alone', () => {
  const text = 'This paragraph never mentions a video at all.';
  assert.equal(stripVideoReferences(text), text);
});

test('stripImagePlaceholders drops a paragraph of nothing but block glyphs', () => {
  const text = '■■■■■■\n\nWhen someone writes a persuasive text, they want their readers to feel a certain way.';
  assert.equal(
    stripImagePlaceholders(text),
    'When someone writes a persuasive text, they want their readers to feel a certain way.',
  );
});

test('stripImagePlaceholders leaves an inline "■" bullet or symbol stand-in alone', () => {
  const text = '■ Check for understanding\n\nThe formula uses H■O for water.';
  assert.equal(stripImagePlaceholders(text), text);
});

test('stripOrphanedSourceCredits drops a known orphaned image-credit line', () => {
  const text =
    'Evidence helps you persuade your readers.\n\nSource: https://mimischeibe.com/\n\n' +
    'For a GED learner, understanding the functions of evidence is crucial.';
  assert.equal(
    stripOrphanedSourceCredits(text),
    'Evidence helps you persuade your readers.\n\nFor a GED learner, understanding the functions of evidence is crucial.',
  );
});

test('stripOrphanedSourceCredits leaves a passage\'s own byline alone', () => {
  const text = 'Source of Passage:\nNewsla.Com\nSmoking in China\nEvery day in China, women go to work...';
  assert.equal(stripOrphanedSourceCredits(text), text);
});

test('stripCaptionInstructions drops a subtitle/CC instructions paragraph', () => {
  const text = [
    'Real content here.',
    '',
    'Click the "CC" (subtitles/closed captions) button at the bottom of the video. Then click on "Subtitles/CC". Then click on "Auto-translate".',
    '',
    'More real content.',
  ].join('\n');
  assert.equal(stripCaptionInstructions(text), 'Real content here.\n\nMore real content.');
});

test('stripCaptionInstructions drops a "want to enable subtitles" prompt', () => {
  const text = [
    'Watch the video below, with tips on how to make and use flashcards.',
    '',
    'Want to enable Spanish sub-titles?',
  ].join('\n');
  assert.equal(
    stripCaptionInstructions(text),
    'Watch the video below, with tips on how to make and use flashcards.',
  );
});

test('stripCaptionInstructions leaves unrelated content alone', () => {
  const text = 'This paragraph never mentions subtitles at all.';
  assert.equal(stripCaptionInstructions(text), text);
});

test('assertNoLeakedQuestions throws when a prompt and one of its options both survive', () => {
  const content = new Map([
    ['Lesson 1: Vocabulary', 'What is the meaning of idyllic? a) perfect b) terrible'],
  ]);
  const questions = new Map([
    ['Lesson 1: Vocabulary', [{ prompt: 'What is the meaning of idyllic?', options: ['perfect', 'terrible'] }]],
  ]);
  assert.throws(() => assertNoLeakedQuestions(content, questions), /still contains/);
});

test('assertNoLeakedQuestions passes when prompts are absent from the content', () => {
  const content = new Map([['Lesson 1: Vocabulary', 'Unrelated reading text.']]);
  const questions = new Map([
    ['Lesson 1: Vocabulary', [{ prompt: 'What is the meaning of idyllic?', options: ['perfect', 'terrible'] }]],
  ]);
  assert.doesNotThrow(() => assertNoLeakedQuestions(content, questions));
});

test('assertNoLeakedQuestions passes when the prompt alone restates a learning objective', () => {
  // A lesson's own "In this lesson... you will learn..." preview can
  // legitimately restate a quiz question verbatim, with none of that
  // question's options anywhere nearby.
  const content = new Map([
    ['Lesson 1: The Scientific Method', 'In this lesson you will learn what is a hypothesis?'],
  ]);
  const questions = new Map([
    [
      'Lesson 1: The Scientific Method',
      [{ prompt: 'What is a hypothesis?', options: ['An educated guess', 'A random guess'] }],
    ],
  ]);
  assert.doesNotThrow(() => assertNoLeakedQuestions(content, questions));
});
