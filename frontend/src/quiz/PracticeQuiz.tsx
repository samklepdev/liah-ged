import { useState } from 'react';
import type { PracticeQuestion } from './api';
import { MathText } from './MathText';
import { MultilineText } from './MultilineText';
import { splitPrompt } from './promptFormat';

function PracticeQuestionCard({ question }: { question: PracticeQuestion }) {
  const [answeredOptionId, setAnsweredOptionId] = useState<string | null>(null);
  const { passage, question: promptText } = splitPrompt(question.prompt);

  return (
    <div className="question-card practice-question">
      {question.imageUrl && (
        <img className="question-image" src={question.imageUrl} alt={question.imageAlt ?? ''} />
      )}
      {passage.length > 0 && (
        <div className="question-passage">
          {passage.map((paragraph, i) => (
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
        {question.options.map((o) => {
          const answered = answeredOptionId !== null;
          const className = [
            'option',
            answered && o.id === answeredOptionId && o.isCorrect && 'correct',
            answered && o.id === answeredOptionId && !o.isCorrect && 'incorrect',
            answered && o.id !== answeredOptionId && o.isCorrect && 'correct',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <li key={o.id}>
              <label className={className}>
                <input
                  type="radio"
                  name={`practice-${question.id}`}
                  value={o.id}
                  checked={o.id === answeredOptionId}
                  disabled={answered}
                  onChange={() => setAnsweredOptionId(o.id)}
                />
                <span className="option-label">{o.label}</span>
                <span>
                  <MathText text={o.body} />
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {answeredOptionId !== null && (
        <MultilineText className="result-explanation" text={question.explanation} />
      )}
    </div>
  );
}

export function PracticeQuiz({ questions }: { questions: PracticeQuestion[] }) {
  return (
    <div className="practice-quiz">
      {questions.map((q) => (
        <PracticeQuestionCard key={q.id} question={q} />
      ))}
    </div>
  );
}
