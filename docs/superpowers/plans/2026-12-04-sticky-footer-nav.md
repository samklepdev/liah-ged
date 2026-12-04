# Sticky Footer Nav Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move every forward-progress button (Take the quiz, Next, Back/Next, Submit quiz) into a fixed footer bar at the bottom of the viewport, filled with the theme's accent color, so it's always visible without scrolling.

**Architecture:** A single shared CSS class, `.page-footer-nav`, added to `frontend/src/App.css`, gives any element `position: fixed` at the viewport bottom with `var(--accent)` background and `var(--on-accent)` text. Three page components (`CourseContentPage`, `TopicPage`, `QuizPage`) apply this class to their existing bottom-nav markup instead of introducing new components. `ReviewGrid` stops rendering its own "Submit quiz" button — that moves into `QuizPage`'s footer so Back and Submit sit together.

**Tech Stack:** React 19 + TypeScript, Vite, Vitest + Testing Library (existing stack, no new dependencies).

## Global Constraints

- No new CSS custom properties — reuse `--accent`, `--on-accent`, `--bg`, `--text-h` already defined in `frontend/src/index.css`.
- `ResultsPage.tsx` is explicitly out of scope — do not touch it.
- Every existing test in `CourseContentPage.test.tsx`, `TopicPage.test.tsx`, and `QuizPage.test.tsx` must keep passing unmodified — they query by role/accessible name, not DOM structure, so they serve as the regression check for this refactor.

---

### Task 1: Shared `.page-footer-nav` CSS

**Files:**
- Modify: `frontend/src/App.css:248-253` (`.course-content`), `frontend/src/App.css:316-323` (insert new rules after this block), `frontend/src/App.css:349` (`.quiz-page`), `frontend/src/App.css:416-419` (`.quiz-nav`)

**Interfaces:**
- Produces: CSS classes `.page-footer-nav` (fixed footer bar), `.page-footer-nav .primary` (solid pill button override), `.footer-back` (outlined secondary button, scoped to `.page-footer-nav .footer-back`). Later tasks apply these classNames in JSX.

- [ ] **Step 1: Add bottom padding to the two content containers so the fixed bar never overlaps content**

In `frontend/src/App.css`, change:

```css
.course-content {
  max-width: 44rem;
  margin: 2.5rem auto;
  padding: 0 1.25rem;
  text-align: left;
}
```

to:

```css
.course-content {
  max-width: 44rem;
  margin: 2.5rem auto;
  padding: 0 1.25rem 5rem;
  text-align: left;
}
```

And change:

```css
.quiz-page { max-width: 42rem; margin: 2rem auto; padding: 0 1.25rem; text-align: left; }
```

to:

```css
.quiz-page { max-width: 42rem; margin: 2rem auto; padding: 0 1.25rem 5rem; text-align: left; }
```

- [ ] **Step 2: Insert the shared footer-bar rules**

In `frontend/src/App.css`, immediately after the `.course-content .primary { ... }` block (ends at line 323, right before `.mastering-ged-body h2 { margin: 1.75rem 0 0.5rem; }`), insert:

```css
.page-footer-nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 1rem;
  padding: 0.85rem 1.5rem;
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: 0 -4px 10px rgba(0, 0, 0, 0.12);
}

.page-footer-nav .primary {
  background: var(--bg);
  color: var(--text-h);
  border: none;
  font-weight: 600;
}

.page-footer-nav .footer-back {
  padding: 0.55rem 1rem;
  border-radius: 0.5rem;
  border: 1px solid var(--on-accent);
  background: none;
  color: var(--on-accent);
  cursor: pointer;
}

.page-footer-nav .footer-back:disabled {
  opacity: 0.45;
  cursor: default;
}
```

This placement is required, not cosmetic: `.course-content .primary` and `.page-footer-nav .primary` have equal CSS specificity (two classes each), so whichever is declared later in the file wins. Declaring `.page-footer-nav .primary` after `.course-content .primary` makes the solid-pill footer style win over the plain outlined-link style for links that end up inside both containers (Tasks 2 and 3).

- [ ] **Step 3: Make `.quiz-nav`'s own layout win over the footer's default, and drop its now-irrelevant margin**

In `frontend/src/App.css`, change:

```css
.quiz-nav {
  display: flex; justify-content: space-between; align-items: center; margin-top: 1.5rem;
}
```

to:

```css
.quiz-nav {
  display: flex; justify-content: space-between; align-items: center;
}
```

`.quiz-nav` is declared after `.page-footer-nav` in the file (Step 2 inserts at line ~324, `.quiz-nav` is further down), so its `justify-content: space-between` overrides the footer's default `flex-end` when both classes are applied to the same element (Task 4). `margin-top` is dropped because the element becomes `position: fixed` in Task 4 and no longer sits in normal document flow under the question/review content.

- [ ] **Step 4: Verify no other selector depends on the removed margin or collides**

Run: `grep -n "quiz-nav" frontend/src/App.css`
Expected: only the one rule from Step 3 — confirms nothing else references `.quiz-nav`.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/App.css
git commit -m "style: add shared sticky footer-nav bar styles"
```

---

### Task 2: Apply the footer bar to `CourseContentPage`

**Files:**
- Modify: `frontend/src/pages/CourseContentPage.tsx:72-74`
- Test: `frontend/src/pages/CourseContentPage.test.tsx` (run only, no edits expected)

**Interfaces:**
- Consumes: `.page-footer-nav` CSS class from Task 1.

- [ ] **Step 1: Wrap the "Take the quiz" link in the footer bar**

In `frontend/src/pages/CourseContentPage.tsx`, change:

```tsx
      <Link to={`/courses/${course.slug}/quiz`} className="primary">
        Take the quiz
      </Link>
    </div>
  );
}
```

to:

```tsx
      <div className="page-footer-nav">
        <Link to={`/courses/${course.slug}/quiz`} className="primary">
          Take the quiz
        </Link>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Run the existing test file to confirm nothing broke**

Run: `npm run test -w frontend -- CourseContentPage.test.tsx`
Expected: PASS (all existing tests, unmodified — they query by role/name, e.g. `screen.findByRole('link', { name: 'Take the quiz' })`, which still resolves).

- [ ] **Step 3: Commit**

```bash
git add frontend/src/pages/CourseContentPage.tsx
git commit -m "feat: pin Take the quiz link to a sticky footer bar"
```

---

### Task 3: Apply the footer bar to `TopicPage`

**Files:**
- Modify: `frontend/src/pages/TopicPage.tsx:92-100`
- Test: `frontend/src/pages/TopicPage.test.tsx` (run only, no edits expected)

**Interfaces:**
- Consumes: `.page-footer-nav` CSS class from Task 1.

- [ ] **Step 1: Wrap the Next/Take-the-quiz link in the footer bar**

In `frontend/src/pages/TopicPage.tsx`, change:

```tsx
      {topic.next ? (
        <Link to={`/courses/${topic.courseSlug}/topics/${topic.next.position}`} className="primary">
          Next: {topic.next.title}
        </Link>
      ) : (
        <Link to={`/courses/${topic.courseSlug}/quiz`} className="primary">
          Take the quiz
        </Link>
      )}
    </div>
  );
}
```

to:

```tsx
      <div className="page-footer-nav">
        {topic.next ? (
          <Link to={`/courses/${topic.courseSlug}/topics/${topic.next.position}`} className="primary">
            Next: {topic.next.title}
          </Link>
        ) : (
          <Link to={`/courses/${topic.courseSlug}/quiz`} className="primary">
            Take the quiz
          </Link>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Run the existing test file to confirm nothing broke**

Run: `npm run test -w frontend -- TopicPage.test.tsx`
Expected: PASS (all existing tests, unmodified — e.g. `screen.findByRole('link', { name: 'Next: Words to know' })` still resolves).

- [ ] **Step 3: Commit**

```bash
git add frontend/src/pages/TopicPage.tsx
git commit -m "feat: pin topic Next/Take-the-quiz link to a sticky footer bar"
```

---

### Task 4: Move Submit out of `ReviewGrid` and pin the quiz nav bar

**Files:**
- Modify: `frontend/src/quiz/ReviewGrid.tsx` (whole file)
- Modify: `frontend/src/pages/QuizPage.tsx:82-92`
- Test: `frontend/src/pages/QuizPage.test.tsx` (run only, no edits expected)

**Interfaces:**
- Consumes: `.page-footer-nav` CSS class from Task 1; `state.submitting: boolean`, `state.back: () => void`, `state.next: () => void`, `state.goTo: (index: number) => void` from `useQuizAttempt` (unchanged, already used in `QuizPage.tsx`).
- Produces: `ReviewGrid` now takes only `{ questions, answers, onJump }` — `onSubmit` and `submitting` are removed from its props, since `QuizPage` renders the Submit button itself.

- [ ] **Step 1: Strip the Submit button and its props out of `ReviewGrid`**

Replace the full contents of `frontend/src/quiz/ReviewGrid.tsx` with:

```tsx
import type { QuizQuestion } from './api';

export function ReviewGrid({
  questions,
  answers,
  onJump,
}: {
  questions: QuizQuestion[];
  answers: Record<string, string>;
  onJump: (index: number) => void;
}) {
  const unanswered = questions.filter((q) => !answers[q.id]);

  return (
    <div className="review-grid">
      <h2>Review before submitting</h2>
      <p className={unanswered.length ? 'review-warning' : 'review-ok'}>
        {unanswered.length === 0
          ? `All ${questions.length} questions answered.`
          : `Answered ${questions.length - unanswered.length} of ${questions.length} — ` +
            `${unanswered.length} still blank. Blank answers are marked wrong.`}
      </p>

      <div className="review-cells">
        {questions.map((q, i) => (
          <button
            key={q.id}
            type="button"
            className={answers[q.id] ? 'review-cell answered' : 'review-cell blank'}
            onClick={() => onJump(i)}
            aria-label={`Question ${q.position}, ${answers[q.id] ? 'answered' : 'blank'}`}
          >
            {q.position}
          </button>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Update `QuizPage` to render `ReviewGrid` with the new props, and build the combined footer bar**

In `frontend/src/pages/QuizPage.tsx`, change:

```tsx
      {onReview ? (
        <ReviewGrid
          questions={quiz.questions}
          answers={answers}
          onJump={state.goTo}
          onSubmit={() => void handleSubmit()}
          submitting={state.submitting}
        />
      ) : (
        <QuestionCard
          question={quiz.questions[index]!}
          selectedOptionId={answers[quiz.questions[index]!.id]}
          onSelect={(optionId) => state.select(quiz.questions[index]!.id, optionId)}
        />
      )}

      <div className="quiz-nav">
        <button type="button" className="primary" onClick={state.back} disabled={index === 0}>
          Back
        </button>
        <span className="quiz-saving">{state.saving ? 'Saving…' : ''}</span>
        {!onReview && (
          <button type="button" className="primary" onClick={state.next}>
            {index === total - 1 ? 'Review' : 'Next'}
          </button>
        )}
      </div>
```

to:

```tsx
      {onReview ? (
        <ReviewGrid questions={quiz.questions} answers={answers} onJump={state.goTo} />
      ) : (
        <QuestionCard
          question={quiz.questions[index]!}
          selectedOptionId={answers[quiz.questions[index]!.id]}
          onSelect={(optionId) => state.select(quiz.questions[index]!.id, optionId)}
        />
      )}

      <div className="quiz-nav page-footer-nav">
        <button type="button" className="footer-back" onClick={state.back} disabled={index === 0}>
          Back
        </button>
        <span className="quiz-saving">{state.saving ? 'Saving…' : ''}</span>
        {onReview ? (
          <button
            type="button"
            className="primary"
            onClick={() => void handleSubmit()}
            disabled={state.submitting}
          >
            {state.submitting ? 'Submitting…' : 'Submit quiz'}
          </button>
        ) : (
          <button type="button" className="primary" onClick={state.next}>
            {index === total - 1 ? 'Review' : 'Next'}
          </button>
        )}
      </div>
```

- [ ] **Step 3: Run the existing test file to confirm nothing broke**

Run: `npm run test -w frontend -- QuizPage.test.tsx`
Expected: PASS (all existing tests, unmodified — including `'submitting navigates to the results route'` and `'a failed submit stays on the quiz and shows the error'`, both of which click `screen.getByRole('button', { name: 'Submit quiz' })` regardless of which component renders it).

- [ ] **Step 4: Commit**

```bash
git add frontend/src/quiz/ReviewGrid.tsx frontend/src/pages/QuizPage.tsx
git commit -m "feat: pin quiz Back/Next/Submit bar to a sticky footer and merge Submit into it"
```

---

### Task 5: Full frontend test suite and manual check

**Files:** none (verification only)

- [ ] **Step 1: Run the full frontend test suite**

Run: `npm run test -w frontend`
Expected: PASS, 0 failures.

- [ ] **Step 2: Start the dev server and manually verify in a browser**

Run: `npm run dev` (from repo root)

Visit a course page, a topic page with long content, and a quiz (through to the Review screen) in the browser. Confirm:
- The footer bar is visible at the bottom of the viewport on every one of these pages without scrolling, regardless of content length.
- The bar is filled with the accent/primary color in both light and dark theme (toggle via the app's theme control).
- On the quiz page, Back sits on the left and Next/Review/Submit on the right, both inside the same colored bar.

- [ ] **Step 3: Commit (only if manual verification required follow-up fixes; otherwise skip — nothing to commit)**
