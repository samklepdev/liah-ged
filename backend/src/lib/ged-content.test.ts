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
  formatExamples,
  formatNumberedParagraphs,
  formatAnswerChoices,
  formatFillInTheBlankItems,
  formatParentheticalAnswerChoices,
  fixDegreeGlyphs,
  restoreKnownParagraphBreaks,
  applyKnownTextFixes,
} from './ged-content.ts';

test('isQuizNoiseLine recognizes the clean Q1./a)/Explanation: dump style', () => {
  assert.ok(isQuizNoiseLine('Q1. What is this?'));
  assert.ok(isQuizNoiseLine('b) two (correct)'));
  assert.ok(isQuizNoiseLine('Explanation: because.'));
  assert.ok(!isQuizNoiseLine('A useful tip.'));
});

test('isQuizNoiseLine leaves a worked example\'s own "Question:" label alone', () => {
  assert.ok(
    !isQuizNoiseLine(
      'Question: Which of the following statements is false? (a) The Soviet Union existed after World War 1.',
    ),
  );
});

test('isQuizNoiseLine leaves a worked example\'s "Explanation and Answer:" conclusion alone', () => {
  assert.ok(!isQuizNoiseLine('Explanation and Answer: To answer the question, let\'s follow the steps we know.'));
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

test('formatExamples breaks a run-on tips list into one paragraph per tip and example', () => {
  const input =
    'If something is described as good or bad, that is often an opinion. Example: My brother is the ' +
    'world\'s best football player. If you can agree or disagree with a statement, it\'s probably an ' +
    'opinion. Example: Food always tastes better with pepper on it.';
  assert.equal(
    formatExamples(input),
    'If something is described as good or bad, that is often an opinion.\n\n' +
      'Example: My brother is the world\'s best football player. If you can agree or disagree with a ' +
      'statement, it\'s probably an opinion.\n\n' +
      'Example: Food always tastes better with pepper on it.',
  );
});

test('formatExamples leaves a single inline "Example:" within an already-correct bullet paragraph alone', () => {
  const text = '• Obelus (÷): This is the classic division symbol. Example: 12÷3=4';
  assert.equal(formatExamples(text), text);
});

test('formatExamples leaves separate bullet paragraphs that each have one "Example:" untouched', () => {
  const text =
    '• Obelus (÷): the classic symbol. Example: 12÷3=4\n\n• Forward Slash (/): used in programming. ' +
    'Example: 12/3=4';
  assert.equal(formatExamples(text), text);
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

test('formatAnswerChoices splits a reading passage off from the QUESTION stem that runs straight into it', () => {
  const input =
    'The drafting of the document was an important step in the founding of our government. ' +
    'QUESTION: What is the main idea of the above passage? Choose the best answer. ' +
    'A. The Declaration of Independence is very famous. ' +
    'B. The Declaration of Independence says that all men are created equal. ' +
    'C. Our government is built on the basic rights stated in the Declaration of Independence. ' +
    'D. The Declaration of Independence declared the end of the American Revolution.';
  assert.equal(
    formatAnswerChoices(input),
    [
      'The drafting of the document was an important step in the founding of our government.',
      'QUESTION: What is the main idea of the above passage? Choose the best answer.',
      'A. The Declaration of Independence is very famous.',
      'B. The Declaration of Independence says that all men are created equal.',
      'C. Our government is built on the basic rights stated in the Declaration of Independence.',
      'D. The Declaration of Independence declared the end of the American Revolution.',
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

test('formatParentheticalAnswerChoices separates a run-on Question stem from its (a)/(b)/(c)/(d) options', () => {
  const input =
    'Then test each statement by looking back at the two maps. Question: Which of the following statements ' +
    'is false? (a) The Soviet Union existed after World War 1. (b) The Ottoman Empire existed before World ' +
    'War 1. (c) Poland existed after World War 1. (d) Germany existed before and after World War 1. When ' +
    'you tested statement (c), you probably found that Russia is not showing on the map.';
  assert.equal(
    formatParentheticalAnswerChoices(input),
    [
      'Then test each statement by looking back at the two maps.',
      'Question: Which of the following statements is false?',
      '(a) The Soviet Union existed after World War 1.',
      '(b) The Ottoman Empire existed before World War 1.',
      '(c) Poland existed after World War 1.',
      '(d) Germany existed before and after World War 1. When you tested statement (c), you probably ' +
        'found that Russia is not showing on the map.',
    ].join('\n\n'),
  );
});

test('formatParentheticalAnswerChoices leaves text with fewer than four parenthetical options untouched', () => {
  const text = 'Question: Pick one. (a) First (b) Second (c) Third';
  assert.equal(formatParentheticalAnswerChoices(text), text);
});

test('formatParentheticalAnswerChoices leaves a Question with no parenthetical options untouched', () => {
  const text = 'Question: What does the word revenues mean in the above text?';
  assert.equal(formatParentheticalAnswerChoices(text), text);
});

test('formatAnswerChoices does not split on an ordinary lowercase "question:" mid-sentence', () => {
  const input =
    'A life under communism means a life without choices. Answer this question: Which fact supports the ' +
    'conclusion? A. It is unfair. B. People became poor. C. People were forced to work. D. It is easy to sell.';
  assert.equal(formatAnswerChoices(input), input);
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

test('stripVideoReferences unwraps a "Speech Transcript +" label', () => {
  const text = 'Speech Transcript + I am happy to join with you today.';
  assert.equal(stripVideoReferences(text), 'I am happy to join with you today.');
});

test('stripVideoReferences unwraps a transcript label that carries its own title before the "+"', () => {
  const text = 'Video Transcript: How To Find Facts In Text? + Some questions will check your understanding.';
  assert.equal(stripVideoReferences(text), 'Some questions will check your understanding.');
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

test('fixDegreeGlyphs restores the degree sign before a temperature unit letter', () => {
  const text = 'Fahrenheit (■F). Celsius (■C). Most countries lie between 60 ■F and 80 ■F.';
  assert.equal(
    fixDegreeGlyphs(text),
    'Fahrenheit (°F). Celsius (°C). Most countries lie between 60 °F and 80 °F.',
  );
});

test('fixDegreeGlyphs leaves an unrelated "■" placeholder alone', () => {
  const text = 'The burning of fossil fuels has increased CO■ in the atmosphere.';
  assert.equal(fixDegreeGlyphs(text), text);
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

test('restoreKnownParagraphBreaks splits a known flattened transcript at its known anchors', () => {
  const text =
    'They wanted to go to Asia to find jewels, money, and spices. One of the explorers was a man named ' +
    'Christopher Columbus. This is why Native Americans were called "Indians." In 1501–1502, another ' +
    'explorer named Amerigo Vespucci sailed on a ship to South America.';
  assert.equal(
    restoreKnownParagraphBreaks(text),
    'They wanted to go to Asia to find jewels, money, and spices.\n\n' +
      'One of the explorers was a man named Christopher Columbus. This is why Native Americans were ' +
      'called "Indians."\n\n' +
      'In 1501–1502, another explorer named Amerigo Vespucci sailed on a ship to South America.',
  );
});

test('restoreKnownParagraphBreaks splits a worked example\'s last answer choice from its explanation', () => {
  const text =
    'D. The Declaration of Independence declared the end of the American Revolution. ' +
    'A is not the main idea because the paragraph isn\'t about how famous the Declaration is.';
  assert.equal(
    restoreKnownParagraphBreaks(text),
    'D. The Declaration of Independence declared the end of the American Revolution.\n\n' +
      'A is not the main idea because the paragraph isn\'t about how famous the Declaration is.',
  );
});

test('restoreKnownParagraphBreaks splits a transcript\'s embedded mini-headings from the prose before them', () => {
  const text =
    'The Progressive Era lasted from about 1890 to 1920. The Progressive Era While segregation ruled in ' +
    'the South, the North faced other issues. ... war duty. World War 1 Meanwhile, there were problems in ' +
    'the rest of the world. ... damages. New borders bring new problems By late 1917, the Central Powers ' +
    'were losing the war.';
  assert.equal(
    restoreKnownParagraphBreaks(text),
    'The Progressive Era lasted from about 1890 to 1920.\n\n' +
      'The Progressive Era While segregation ruled in the South, the North faced other issues. ... war duty.\n\n' +
      'World War 1 Meanwhile, there were problems in the rest of the world. ... damages.\n\n' +
      'New borders bring new problems By late 1917, the Central Powers were losing the war.',
  );
});

test('restoreKnownParagraphBreaks is a no-op where an anchor is already paragraph-initial', () => {
  const text = 'A map caption.\n\nOne of the explorers was a man named Christopher Columbus.';
  assert.equal(restoreKnownParagraphBreaks(text), text);
});

test('restoreKnownParagraphBreaks splits a transcript\'s "civil rights" mini-headings from the prose before them', () => {
  const text =
    'People felt it was time to stand up for the civil rights of African Americans. The civil rights movement ' +
    'A few important events started the civil rights movement. ... attacked. New civil rights laws On July 2, ' +
    '1964, President Lyndon Johnson signed the Civil Rights Act.';
  assert.equal(
    restoreKnownParagraphBreaks(text),
    'People felt it was time to stand up for the civil rights of African Americans.\n\n' +
      'The civil rights movement A few important events started the civil rights movement. ... attacked.\n\n' +
      'New civil rights laws On July 2, 1964, President Lyndon Johnson signed the Civil Rights Act.',
  );
});

test('restoreKnownParagraphBreaks splits the Cold War transcript\'s mini-headings from the prose before them', () => {
  const text =
    'After World War 2, the United States took a leading role in world affairs. The two superpowers World ' +
    'War 2 had destroyed cities and land in Europe and Japan. ... in those countries. The Cold War begins ' +
    'The two great nations began to compete for power in a long struggle known as the Cold War. ... ' +
    'communist nations. The wars in Korea and Vietnam The United States and the Soviet Union took the ' +
    'Cold War to Asia. ... withdrew from the war. The end of the Cold War By the 1980s, many people were ' +
    'unhappy living under communism.';
  assert.equal(
    restoreKnownParagraphBreaks(text),
    'After World War 2, the United States took a leading role in world affairs.\n\n' +
      'The two superpowers World War 2 had destroyed cities and land in Europe and Japan. ... in those ' +
      'countries.\n\n' +
      'The Cold War begins The two great nations began to compete for power in a long struggle known as ' +
      'the Cold War. ... communist nations.\n\n' +
      'The wars in Korea and Vietnam The United States and the Soviet Union took the Cold War to Asia. ... ' +
      'withdrew from the war.\n\n' +
      'The end of the Cold War By the 1980s, many people were unhappy living under communism.',
  );
});

test('restoreKnownParagraphBreaks splits the Human Migration "Which photo shows" Q&A units apart', () => {
  const text =
    'Photo D shows a group with animals. We know that many nomads travel with livestock, so we can ' +
    'conclude they are nomads. Which photo shows (2) migrant workers? Photo C shows people working in ' +
    'fields, so we can easily conclude they are migrant workers. Which photo shows (3) immigrants? Photo ' +
    'A shows a man behind the counter of a small shop. That leaves (4) refugees. Photo B shows a group ' +
    'of people traveling along a muddy path.';
  const result = restoreKnownParagraphBreaks(text);
  assert.ok(result.includes('they are nomads.\n\nWhich photo shows (2) migrant workers?'));
  assert.ok(result.includes('they are migrant workers.\n\nWhich photo shows (3) immigrants?'));
  assert.ok(result.includes('a small shop.\n\nThat leaves (4) refugees.'));
});

test('restoreKnownParagraphBreaks splits the Human Migration transcript\'s mini-headings from the prose before them', () => {
  const text =
    'Refugees are forced to migrate because of danger or persecution. Nomads A nomadic Tuareg herder ' +
    'leads cattle to water. ... traditional nomadic peoples. Migrant workers Migrant workers in Europe and ' +
    'the United States are modern-day nomads. ... a migrant worker. Immigrants Immigrants are migrants ' +
    'who move to live in another country. ... an immigrant. Refugees Some of you reading this came to the ' +
    'United States as refugees. ... another country. Push and pull When talking about migration, people ' +
    'sometimes use the term push and pull.';
  const result = restoreKnownParagraphBreaks(text);
  assert.ok(result.includes('persecution.\n\nNomads A nomadic'));
  assert.ok(result.includes('nomadic peoples.\n\nMigrant workers Migrant workers'));
  assert.ok(result.includes('a migrant worker.\n\nImmigrants Immigrants are migrants'));
  assert.ok(result.includes('an immigrant.\n\nRefugees Some of you'));
  assert.ok(result.includes('another country.\n\nPush and pull When talking'));
});

test('restoreKnownParagraphBreaks splits the Ancient Civilizations transcript\'s mini-headings from the prose before them', () => {
  const text =
    'So the earliest societies are known as ancient civilizations. From Nomads to Civilizations The ' +
    'earliest humans appeared between 2 and 4 million years ago. ... King Hammurabi of Babylon. ' +
    'Mesopotamia Mesopotamia was also called the Fertile Crescent because the land was good for growing crops.';
  assert.equal(
    restoreKnownParagraphBreaks(text),
    'So the earliest societies are known as ancient civilizations.\n\n' +
      'From Nomads to Civilizations The earliest humans appeared between 2 and 4 million years ago. ... ' +
      'King Hammurabi of Babylon.\n\n' +
      'Mesopotamia Mesopotamia was also called the Fertile Crescent because the land was good for growing crops.',
  );
});

test('restoreKnownParagraphBreaks leaves unrelated content untouched', () => {
  const text = 'Nothing here mentions Columbus or Vespucci at all.';
  assert.equal(restoreKnownParagraphBreaks(text), text);
});

test('applyKnownTextFixes punctuates the unpunctuated Mesopotamian civilizations list and breaks the sentence after it', () => {
  const text =
    'Some of the peoples, or civilizations, that emerged from Mesopotamia were: Sumerians Akkadians ' +
    'Babylonians Assyrians After Mesopotamia, there were many other civilizations or societies.';
  assert.equal(
    applyKnownTextFixes(text),
    'Some of the peoples, or civilizations, that emerged from Mesopotamia were: Sumerians, Akkadians, ' +
      'Babylonians, and Assyrians.\n\nAfter Mesopotamia, there were many other civilizations or societies.',
  );
});

test('applyKnownTextFixes leaves unrelated content untouched', () => {
  const text = 'Nothing here mentions Sumerians, Akkadians, Babylonians, or Assyrians.';
  assert.equal(applyKnownTextFixes(text), text);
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
