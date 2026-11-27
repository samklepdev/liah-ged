import type { QuizQuestion } from './api';
import { MathText } from './MathText';

export function QuestionCard({
  question,
  selectedOptionId,
  onSelect,
}: {
  question: QuizQuestion;
  selectedOptionId: string | undefined;
  onSelect: (optionId: string) => void;
}) {
  // A prompt that quotes a reading passage carries it as leading paragraphs,
  // one per line, with the actual question as the last line — e.g. "Please
  // read the article below...\n1) ...\n2) ...\nQUESTION: ...". Set the
  // passage apart from the question itself so the two don't read as one
  // undifferentiated block of text.
  const paragraphs = question.prompt.split('\n').filter((line) => line.trim().length > 0);
  const promptText = paragraphs[paragraphs.length - 1]!;
  const passageParagraphs = paragraphs.slice(0, -1);

  return (
    <div className="question-card">
      <p className="question-module">{question.moduleTitle}</p>
      {passageParagraphs.length > 0 && (
        <div className="question-passage">
          {passageParagraphs.map((paragraph, i) => (
            <p key={i}>
              <MathText text={paragraph} />
            </p>
          ))}
        </div>
      )}
      <p className="question-prompt">
        <MathText text={promptText} />
      </p>

      <ul className="option-list">
        {question.options.map((o) => (
          <li key={o.id}>
            <label className={o.id === selectedOptionId ? 'option selected' : 'option'}>
              <input
                type="radio"
                name={`q-${question.id}`}
                value={o.id}
                checked={o.id === selectedOptionId}
                onChange={() => onSelect(o.id)}
              />
              <span className="option-label">{o.label}</span>
              <span>
                <MathText text={o.body} />
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
