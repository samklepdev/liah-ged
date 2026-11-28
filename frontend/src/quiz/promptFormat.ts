// A prompt that quotes a reading passage carries it as leading paragraphs,
// one per line, with the actual question as the last line — e.g. "Please
// read the article below...\n1) ...\n2) ...\nQUESTION: ...".
export function splitPrompt(prompt: string): { passage: string[]; question: string } {
  const lines = prompt.split('\n').filter((line) => line.trim().length > 0);
  return { passage: lines.slice(0, -1), question: lines[lines.length - 1]! };
}
