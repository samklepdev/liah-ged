import type { QuizQuestion } from './api';
import { MathText } from './MathText';
import { splitPrompt } from './promptFormat';

export function QuestionCard({
  question,
  selectedOptionId,
  onSelect,
}: {
  question: QuizQuestion;
  selectedOptionId: string | undefined;
  onSelect: (optionId: string) => void;
}) {
  const { passage: passageParagraphs, question: promptText } = splitPrompt(question.prompt);

  return (
    <div className="question-card">
      <p className="question-module">{question.moduleTitle}</p>
      {question.imageUrl && (
        <img className="question-image" src={question.imageUrl} alt={question.imageAlt ?? ''} />
      )}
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
