import { Fragment } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

// Quiz content data uses `{$...$}` for inline math and `$$...$$` for block math.
const MATH_PATTERN = /\{\$(.+?)\$\}|\$\$(.+?)\$\$/gs;

function renderLatex(latex: string): string {
  try {
    return katex.renderToString(latex, { throwOnError: false });
  } catch {
    return latex;
  }
}

export function MathText({ text }: { text: string }) {
  const parts: Array<{ math: boolean; value: string }> = [];
  let lastIndex = 0;

  for (const match of text.matchAll(MATH_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      parts.push({ math: false, value: text.slice(lastIndex, index) });
    }
    parts.push({ math: true, value: match[1] ?? match[2] ?? '' });
    lastIndex = index + match[0].length;
  }
  if (lastIndex < text.length) {
    parts.push({ math: false, value: text.slice(lastIndex) });
  }

  return (
    <>
      {parts.map((part, i) =>
        part.math ? (
          <span key={i} dangerouslySetInnerHTML={{ __html: renderLatex(part.value) }} />
        ) : (
          <Fragment key={i}>{part.value}</Fragment>
        ),
      )}
    </>
  );
}
