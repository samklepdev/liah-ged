# Sticky footer nav for forward-progress buttons

## Problem

The "next" action on course/topic/quiz pages (Next, Take the quiz, Review,
Submit quiz) renders inline at the end of the content. On longer topics the
learner has to scroll to find it.

## Design

A shared `.page-footer-nav` style: a bar fixed to the bottom of the
viewport, full browser width, filled with `var(--accent)` background and
`var(--on-accent)` text (the existing theme accent/primary color — works in
both light and dark themes with no new color tokens). Same stacking layer as
the top navbar (`z-index: 30`), with a top shadow to separate it from
content. Primary action button renders as a solid pill using `var(--bg)` as
its background so it pops against the colored bar; a secondary Back button
(quiz page only) is an outlined/ghost button in `var(--on-accent)`.

Pages affected, and what moves into the bar:

1. **`CourseContentPage.tsx`** — "Take the quiz" link.
2. **`TopicPage.tsx`** — "Next: {title}" / "Take the quiz" link.
3. **`QuizPage.tsx`**:
   - Question view: existing Back (left) / Next (right) bar (`.quiz-nav`)
     gets the fixed/colored treatment, same layout.
   - Review view: Back stays on the left; the Review screen's "Submit quiz"
     button (currently rendered inside `ReviewGrid`, not in `.quiz-nav`)
     moves out of `ReviewGrid` and into the footer bar on the right, so Back
     and Submit sit together consistently with the question view.

**Out of scope**: `ResultsPage.tsx` ("Retake the quiz" / "Back to quizzes")
— not a sequential forward-progress action, excluded by explicit user
confirmation.

## Implementation notes

- `ReviewGrid` stops rendering its own submit button; it takes an
  `onSubmit`/`submitting` pair up via props as before, but `QuizPage` now
  renders the Submit button itself, inside the shared footer markup,
  swapping in for Next/Review when `onReview` is true.
- Content containers (`.course-content`, `.quiz-page`) get bottom padding
  added so the fixed bar never overlaps the last line of content or the
  review grid.
- No new CSS variables — reuse `--accent`, `--on-accent`, `--bg`.
