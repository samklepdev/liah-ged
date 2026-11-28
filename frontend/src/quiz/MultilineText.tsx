import { MathText } from './MathText';

// Explanation text comes from scraped source material: real paragraph breaks
// are mixed in with line-wrap artifacts that split mid-sentence (a quote's
// closing punctuation on its own line, "Explanation" and ":" torn apart,
// "b" and ")" torn apart). Splitting on every '\n' renders those artifacts
// as their own one-word paragraphs, so reconstruct paragraphs instead:
// glue stray leading punctuation back onto the previous line, glue a lone
// "Answer:"/"Explanation:" label onto the line that follows it, then only
// start a new paragraph where a line ends a sentence and isn't continued by
// the next (or the next line is a bullet or another label).
function formatParagraphs(text: string): string[] {
  const rawLines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const fixed: string[] = [];
  for (const line of rawLines) {
    if (fixed.length > 0 && (line === ':' || /^[,)]/.test(line))) {
      fixed[fixed.length - 1] += line;
    } else {
      fixed.push(line);
    }
  }

  const merged: string[] = [];
  for (let i = 0; i < fixed.length; i++) {
    const line = fixed[i]!;
    if (/^(Answer|Explanation):$/.test(line) && i + 1 < fixed.length) {
      merged.push(`${line} ${fixed[i + 1]}`);
      i++;
    } else {
      merged.push(line);
    }
  }

  const bulletPattern = /^[–\-•]/;
  const labelPattern = /^(Answer|Explanation):/;
  const sentenceEnd = /[.!?]["'”’]*$/;
  const continuation = /^[,;:)"'’”]|^[a-z]/;

  const paragraphs: string[] = [];
  let current = '';
  for (const line of merged) {
    if (!current) {
      current = line;
      continue;
    }
    const startNew =
      bulletPattern.test(line) ||
      labelPattern.test(line) ||
      (sentenceEnd.test(current) && !continuation.test(line));
    if (startNew) {
      paragraphs.push(current);
      current = line;
    } else {
      current = `${current} ${line}`;
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs;
}

export function MultilineText({ text, className }: { text: string; className?: string }) {
  const paragraphs = formatParagraphs(text);
  return (
    <div className={className}>
      {paragraphs.map((paragraph, i) => (
        <p key={i}>
          <MathText text={paragraph} />
        </p>
      ))}
    </div>
  );
}
