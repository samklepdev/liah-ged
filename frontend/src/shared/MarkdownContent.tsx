import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';

// Lesson content uses `{$...$}` for inline math instead of the standard `$...$`
// that remark-math expects. Normalize it before handing off to the markdown pipeline.
function normalizeMath(content: string): string {
  return content.replace(/\{\$(.+?)\$\}/gs, '$$$1$');
}

export function MarkdownContent({ content }: { content: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
      {normalizeMath(content)}
    </Markdown>
  );
}
