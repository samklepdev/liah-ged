# Certificate claim page — design

## Context

The diploma certificate feature already exists end-to-end on the backend:
`certificate.model.ts`'s `getEligibilitySummary(userId)` aggregates across
**all active courses** (eligible = every active course's best score meets
that course's `passScore`), `checkAndIssueCertificate(userId)` is an
idempotent issue-or-return, and `lib/certificate-pdf.ts` renders a navy/gold
landscape PDF via `pdfkit`. `certificate.controller.ts` wires `GET
/certificates/me`, `GET /certificates/:id/download`, and a public `GET
/certificates/verify/:verificationId`.

The gap is entirely in the frontend experience, plus one backend seam: today
`GET /certificates/me` **silently issues** the certificate as a side effect
of a plain status check, and the only UI is a small `CertificateCard` wedged
into the Progress page — a quiet download link, no sense of occasion. The
user wants a dedicated page reached once all 4 subjects are done, with an
explicit claim action, a confetti celebration, and a nicer-looking
certificate.

Design decisions below were made collaboratively, including a visual
companion session where the user picked the "Classic Double Border"
direction (refined version of the current PDF look) over two more
decorative alternatives (seal & ribbon, subject-name breakdown).

## Decisions

1. **Split status-check from issuance.** `GET /certificates/me` becomes
   read-only. A new `POST /certificates/claim` performs the actual issuing.
   This is required for the "confetti only on explicit claim" requirement —
   the Progress page's passive status check must not pre-empt the reveal.
2. **New dedicated route `/certificate`**, always listed in the sidebar nav
   (not hidden until eligible) — shows a locked progress state before
   eligibility, so users have a consistent place to check and something to
   work toward.
3. **Confetti fires once, client-side, only on a successful claim** — not on
   every visit to an already-issued certificate.
4. **`canvas-confetti`** (tiny, zero-dependency npm package) over a
   hand-rolled effect — the frontend has very few dependencies today, but
   this one is small and purpose-built enough to justify adding.
5. **On-page HTML preview of the certificate, rendered by a shared
   `CertificateFace` component, kept in sync with the PDF by hand** (same
   data shape, same two hex colors), not by generating the PDF from the
   HTML. Pixel-parity-via-headless-browser was considered and rejected as
   overkill for a one-page document.
6. **Visual direction: Classic Double Border**, refined — navy outer rule,
   gold inner rule, circular "LH" seal, serif headings. This applies to both
   `certificate-pdf.ts` and the new `CertificateFace.tsx`.
7. **"All 4 subjects" maps directly to the existing `getEligibilitySummary`
   course-level aggregate** — no behavior change there. A new
   per-subject breakdown is added alongside it purely for the locked-state
   UI, which shows per-subject progress (one row per subject), not
   per-course.

## Changes

### Backend

**`backend/src/models/certificate.model.ts`**
- Add `getSubjectProgress(userId): Promise<{ slug: string; title: string;
  passed: boolean }[]>` — one row per active subject (so the frontend can
  show which subjects are done, not just a count), where `passed` is true
  when every one of that subject's active courses meets its `passScore` for
  this user. Implementation mirrors `countPassedActiveCourses`, grouped by
  `subjects.id` instead of ungrouped, joined to `subjects` for slug/title.
- `getEligibilitySummary` unchanged (still the source of truth for
  `eligible`).

**`backend/src/controllers/certificate.controller.ts`**
- `getMine` (`GET /certificates/me`): stop calling
  `checkAndIssueCertificate`. If `findCertificateByUserId` returns a row,
  respond `{status:'issued', certificate}` (unchanged shape). Otherwise call
  `getEligibilitySummary` + `getSubjectProgress` and respond:
  ```ts
  { status: 'locked', subjects: { slug, title, passed }[], remainingCourses, totalCourses, eligible }
  ```
  (`eligible` lets the frontend distinguish "locked, still working" from
  "locked, but all courses passed — ready to claim" without a second call.)
- New `claim` handler (`POST /certificates/claim`): calls
  `checkAndIssueCertificate(userId)`. If it returns a certificate, respond
  `{status:'issued', certificate}` (201 if newly inserted is not
  distinguished — idempotent same as today). If it returns `null`
  (not eligible), respond `403` with the same locked-shape body as `getMine`
  so the frontend can re-render the current state inline.

**`backend/src/routes/certificate.routes.ts`**
- Add `certificateRouter.post('/certificates/claim', requireAuth,
  certificate.claim);`

**Tests**
- `certificate.controller.test.ts`: split expectations — `getMine` no
  longer issues; add cases for the new `claim` endpoint (success path,
  not-yet-eligible 403 path, already-issued idempotent path).
- `certificate.model.test.ts`: add `getSubjectProgress` cases (0 of 4, 2 of
  4 with one subject partially passed, 4 of 4).

### Frontend

**`frontend/src/certificates/api.ts`**
- Update `CertificateStatus` locked variant to include `subjects: {slug,
  title, passed}[]`, `remainingCourses`, `totalCourses`, `eligible`.
- Add `claim: () => request<CertificateStatus>('/certificates/claim', {
  method: 'POST' })`.

**`frontend/src/certificates/CertificateFace.tsx` (new)**
- Pure presentational component: `{ recipientName, verificationId, issuedAt
  }` → the on-page certificate markup (navy double border, gold inner rule,
  "LH" seal, serif type), styled via new `.cert-face*` classes in `App.css`
  using the existing `--text-h`/`--accent` custom properties so it stays
  theme-aware. Used by both `CertificatePage` and, optionally later, nowhere
  else for now.

**`frontend/src/pages/CertificatePage.tsx` (new)**
- Route: `/certificate` (added to `router.tsx`, requires auth like other
  course pages).
- On mount: `certificatesApi.getMine()`. Three render states:
  - **Locked, not yet eligible** (`status:'locked', eligible:false`): one row
    per entry in `subjects`, each with a ✓ or ○ based on its `passed` flag
    and labeled with its `title`.
  - **Eligible, not yet claimed** (`status:'locked', eligible:true`): "You
    did it!" + **Claim your certificate** button.
  - **Issued** (`status:'issued'`): `CertificateFace` preview + verification
    ID + **Download PDF** link (`certificatesApi.downloadUrl`, unchanged).
- Claim button: calls `certificatesApi.claim()`; on success, fires
  `confetti()` once then re-renders as issued; on 403 (race), shows an
  inline error and refreshes state from the error response body; disabled
  while the request is in flight.

**`frontend/src/certificates/CertificateCard.tsx`**
- Simplified to a read-only summary pointing at `/certificate` — drop the
  download link and the "subjects remaining" copy's role as the primary UI;
  it becomes a one-line teaser: locked → "N of 4 subjects complete — view
  your certificate", issued → "Certificate earned — view your certificate."
  Both link to `/certificate`; no claim/download affordance lives here
  anymore.

**`frontend/src/shell/SidebarNav.tsx`**
- Add a permanent "Certificate" nav item linking to `/certificate`.

**`frontend/src/App.css`**
- New `.cert-face*` rules for the on-page preview (modeled on the approved
  mockup: navy 3px outer border, 1px gold inset border, circular seal,
  serif headings) plus minor additions for the locked-state subject
  checklist and the claim button, reusing existing button/card patterns
  (`--accent`, `--on-accent`, `.cert-card-download` as a base).

**`backend/src/lib/certificate-pdf.ts`**
- No structural change — already matches the approved "Classic Double
  Border" direction. Spot-check the HTML preview and PDF side by side once
  built; adjust either's spacing/sizing only if they read as inconsistent.

### Dependencies

- `frontend/package.json`: add `canvas-confetti` + `@types/canvas-confetti`
  (dev).

## Testing

- Backend: see above (`certificate.controller.test.ts`,
  `certificate.model.test.ts`).
- Frontend:
  - `CertificatePage.test.tsx`: renders each of the 3 states from mocked API
    responses; claim button calls `claim()` and triggers confetti (mock
    `canvas-confetti`) only on success; 403 race path shows inline error and
    does not fire confetti.
  - `CertificateCard.test.tsx`: update for the simplified read-only copy and
    link-to-`/certificate` behavior.
  - `CertificateFace.test.tsx`: renders recipient name, verification ID,
    and formatted issue date.

## Out of scope

- Changing `getEligibilitySummary`'s all-active-courses definition of
  "complete" — confirmed to already mean "all 4 subjects."
- Per-subject certificates (one combined diploma certificate only, as today).
- Social sharing of the certificate, email delivery, or printing
  optimizations beyond the existing PDF download.
- Admin-side certificate management/revocation UI.
