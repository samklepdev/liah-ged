# Certificate Claim Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give users a dedicated `/certificate` page where, once all 4 subjects are complete, they can explicitly claim their diploma certificate (with a one-time confetti celebration) and see/download a nicely designed certificate.

**Architecture:** The backend's `GET /certificates/me` stops silently issuing the certificate as a side effect of a status check; a new `POST /certificates/claim` does the issuing. A new per-subject progress query (`getSubjectProgress`) backs a locked-state checklist. The frontend gets a new `CertificatePage` (three states: locked / eligible-unclaimed / issued), a new `CertificateFace` component that renders an HTML preview of the certificate (hand-matched to the existing PDFKit design, not code-shared with it), and a simplified `CertificateCard` that now just teases the `/certificate` page from the Progress page. Confetti fires once, client-side, only on a successful claim.

**Tech Stack:** Express 5 + Drizzle ORM + Postgres (backend), React 19 + react-router 8 + Vitest (frontend), `node:test` (backend tests), new dependency `canvas-confetti`.

## Global Constraints

- Backend tests use `node:test` + `node:assert/strict`, run via `node --import tsx --env-file=.env.test --test --test-concurrency=1 "src/**/*.test.ts"` from `backend/`. Every backend test file must reset the DB in `before`/`beforeEach` via `resetDb()` from `../test/helpers/db.ts` and close it in `after` via `closeDb()`.
- Frontend tests use Vitest + Testing Library, run via `npm test -w frontend` (or `npx vitest run <path>` from `frontend/`). `restoreMocks: true` is set globally — no manual `vi.restoreAllMocks()` needed between tests.
- All new/changed TypeScript must type-check: `npm run typecheck -w backend` and `npm run build -w frontend` (the frontend typecheck is folded into its build).
- Follow existing error-handling convention: catch blocks set `err instanceof Error ? err.message : '<generic fallback>'` into local state; no new toast usage for this feature (confetti is the celebration, not a toast).
- No DB schema/migration changes — `getSubjectProgress` only queries existing `subjects`, `courses`, `attempts` tables.
- Dependency addition: `canvas-confetti` (runtime) + `@types/canvas-confetti` (dev), installed into the `frontend` workspace only.

---

## Task 1: Backend — per-subject progress query

**Files:**
- Modify: `backend/src/models/certificate.model.ts`
- Test: `backend/src/models/certificate.model.test.ts`

**Interfaces:**
- Produces: `export type SubjectProgress = { slug: string; title: string; passed: boolean }` and `export async function getSubjectProgress(userId: string): Promise<SubjectProgress[]>` from `backend/src/models/certificate.model.ts`. Returned array is sorted by `title` ascending. A subject appears in the array only if it has at least one active course (mirrors `countActiveCourses`'s existing exclusion of subjects with none).

- [ ] **Step 1: Write the failing tests**

Add to `backend/src/models/certificate.model.test.ts`, after the existing `import` block (add `subjects` isn't needed as a new import — it's already imported) and after the existing `makeSubjectWithCourse`/`submitScore` helpers, add a new helper and the test cases. Replace the import line:

```ts
import {
  checkAndIssueCertificate,
  findCertificateByUserId,
  getEligibilitySummary,
} from './certificate.model.ts';
```

with:

```ts
import {
  checkAndIssueCertificate,
  findCertificateByUserId,
  getEligibilitySummary,
  getSubjectProgress,
} from './certificate.model.ts';
```

Then add this helper right after `makeSubjectWithCourse` (so it can create a second course in the *same* subject — `makeSubjectWithCourse` always makes a new subject):

```ts
async function addCourseToSubject(subjectId: string, passScore = 8) {
  const [course] = await db
    .insert(courses)
    .values({
      subjectId,
      position: 2,
      slug: `course-${Date.now()}-${Math.random()}`,
      title: 'Second Course',
      passScore,
      questionCount: 10,
    })
    .returning();
  return course!;
}
```

This needs `subjects` to come back from `makeSubjectWithCourse` as well, so its id is available. Change `makeSubjectWithCourse` to return both:

```ts
async function makeSubjectWithCourse(passScore = 8) {
  const [subject] = await db
    .insert(subjects)
    .values({ slug: `subject-${Date.now()}-${Math.random()}`, title: 'Test Subject' })
    .returning();
  const [course] = await db
    .insert(courses)
    .values({
      subjectId: subject!.id,
      position: 1,
      slug: `course-${Date.now()}-${Math.random()}`,
      title: 'Test Course',
      passScore,
      questionCount: 10,
    })
    .returning();
  return { subject: subject!, course: course! };
}
```

This is a breaking change to every existing call site in this file (`const courseA = await makeSubjectWithCourse(8);` etc., which currently destructure the course directly). Update every existing call site in `certificate.model.test.ts` from:

```ts
const courseA = await makeSubjectWithCourse(8);
```

to:

```ts
const { course: courseA } = await makeSubjectWithCourse(8);
```

— there are 5 call sites in the file (`courseA`, `courseB` in two tests, plus the single `course` in the last two tests). Apply the same `{ course: ... } = await makeSubjectWithCourse(...)` rename pattern to each, keeping each call's original variable name (`courseA`, `courseB`, `course`).

Now append the new test cases at the end of the file:

```ts
test('getSubjectProgress: a subject with no attempts is not passed', async () => {
  const user = await createUser('Subject', 'NoAttempts', 'hash', 'user', false);
  const { subject } = await makeSubjectWithCourse(8);

  const progress = await getSubjectProgress(user.id);
  assert.deepEqual(progress, [{ slug: subject.slug, title: subject.title, passed: false }]);
});

test('getSubjectProgress: a subject is only passed when every one of its courses is passed', async () => {
  const user = await createUser('Subject', 'Partial', 'hash', 'user', false);
  const { subject, course: courseA } = await makeSubjectWithCourse(8);
  const courseB = await addCourseToSubject(subject.id, 8);
  await submitScore(user.id, courseA.id, 9);
  // courseB never attempted

  const progress = await getSubjectProgress(user.id);
  assert.deepEqual(progress, [{ slug: subject.slug, title: subject.title, passed: false }]);

  await submitScore(user.id, courseB.id, 8);
  const progressAfter = await getSubjectProgress(user.id);
  assert.deepEqual(progressAfter, [{ slug: subject.slug, title: subject.title, passed: true }]);
});

test('getSubjectProgress: returns one row per active-course subject, sorted by title', async () => {
  const user = await createUser('Subject', 'Multiple', 'hash', 'user', false);
  const { subject: subjectB, course: courseB } = await makeSubjectWithCourse(8);
  await db.update(subjects).set({ title: 'B Subject' }).where(eq(subjects.id, subjectB.id));
  const { subject: subjectA, course: courseA } = await makeSubjectWithCourse(8);
  await db.update(subjects).set({ title: 'A Subject' }).where(eq(subjects.id, subjectA.id));
  await submitScore(user.id, courseA.id, 9);
  await submitScore(user.id, courseB.id, 2);

  const progress = await getSubjectProgress(user.id);
  assert.deepEqual(progress, [
    { slug: subjectA.slug, title: 'A Subject', passed: true },
    { slug: subjectB.slug, title: 'B Subject', passed: false },
  ]);
});
```

The last test needs `eq` and `subjects` available — add `eq` to the existing drizzle import at the top of the file:

```ts
import { eq } from 'drizzle-orm';
```

(placed alongside the other imports at the top, after the `node:test`/`node:assert` imports and before `resetDb`/`closeDb`).

- [ ] **Step 2: Run tests to verify they fail**

Run from `backend/`:
```bash
node --import tsx --env-file=.env.test --test --test-concurrency=1 src/models/certificate.model.test.ts
```
Expected: compile error or `getSubjectProgress is not a function` — it doesn't exist yet. (The call-site rename to `makeSubjectWithCourse` will also break the pre-existing tests until Step 2 of this task's rename is applied — apply the rename first, confirm those still pass conceptually, then add `getSubjectProgress` calls.)

- [ ] **Step 3: Implement `getSubjectProgress`**

In `backend/src/models/certificate.model.ts`, change the import line:

```ts
import { attempts, certificates, courses } from './schema.ts';
```

to:

```ts
import { attempts, certificates, courses, subjects } from './schema.ts';
```

Add this type and function after `countPassedActiveCourses` (right before the `getEligibilitySummary` doc comment):

```ts
export type SubjectProgress = { slug: string; title: string; passed: boolean };

/**
 * One row per subject that has at least one active course, each with
 * whether this user has passed every one of that subject's active courses.
 * Powers the certificate page's locked-state checklist — unlike
 * `getEligibilitySummary`, this needs to say *which* subjects are done, not
 * just a count.
 */
export async function getSubjectProgress(userId: string): Promise<SubjectProgress[]> {
  const rows = await db
    .select({
      subjectId: subjects.id,
      subjectSlug: subjects.slug,
      subjectTitle: subjects.title,
      passScore: courses.passScore,
      best: max(attempts.score),
    })
    .from(subjects)
    .innerJoin(courses, and(eq(courses.subjectId, subjects.id), eq(courses.isActive, true)))
    .leftJoin(attempts, and(eq(attempts.courseId, courses.id), eq(attempts.userId, userId)))
    .groupBy(subjects.id, subjects.slug, subjects.title, courses.id, courses.passScore);

  const bySubject = new Map<string, { slug: string; title: string; allPassed: boolean }>();
  for (const row of rows) {
    const coursePassed = row.best !== null && Number(row.best) >= row.passScore;
    const existing = bySubject.get(row.subjectId);
    if (existing) {
      existing.allPassed = existing.allPassed && coursePassed;
    } else {
      bySubject.set(row.subjectId, {
        slug: row.subjectSlug,
        title: row.subjectTitle,
        allPassed: coursePassed,
      });
    }
  }

  return [...bySubject.values()]
    .map((s) => ({ slug: s.slug, title: s.title, passed: s.allPassed }))
    .sort((a, b) => a.title.localeCompare(b.title));
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --import tsx --env-file=.env.test --test --test-concurrency=1 src/models/certificate.model.test.ts
```
Expected: all tests in the file PASS, including the 3 new `getSubjectProgress` tests and the pre-existing ones (now using the renamed `{ course } = await makeSubjectWithCourse(...)` destructure).

- [ ] **Step 5: Typecheck and commit**

```bash
cd backend && npm run typecheck && cd ..
git add backend/src/models/certificate.model.ts backend/src/models/certificate.model.test.ts
git commit -m "$(cat <<'EOF'
Add getSubjectProgress for per-subject certificate progress

Backs the certificate page's locked-state checklist, which needs to
show which subjects are done, not just a passed-course count.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Backend — split status check from issuance, add claim endpoint

**Files:**
- Modify: `backend/src/controllers/certificate.controller.ts`
- Modify: `backend/src/routes/certificate.routes.ts`
- Test: `backend/src/controllers/certificate.controller.test.ts`

**Interfaces:**
- Consumes: `getEligibilitySummary`, `getSubjectProgress`, `checkAndIssueCertificate`, `findCertificateByUserId` from `../models/certificate.model.ts` (the first three return `EligibilitySummary`, `SubjectProgress[]`, `CertificateRow | null` respectively, as defined in Task 1 and the pre-existing model).
- Produces: `GET /api/v1/certificates/me` → `{status:'issued', certificate:{id,verificationId,issuedAt}}` or `{status:'locked', subjects: SubjectProgress[], remainingCourses: number, totalCourses: number, eligible: boolean}`, **no longer issues**. New `POST /api/v1/certificates/claim` → same two response shapes, 200 on success (issued, whether newly created or already existing), 403 with `{error: string}` when not yet eligible.

- [ ] **Step 1: Write the failing tests**

In `backend/src/controllers/certificate.controller.test.ts`, replace the existing `'GET /certificates/me reports locked status before completion'` test with:

```ts
test('GET /certificates/me reports locked status with per-subject detail, and does not issue', async () => {
  const { cookie } = await registerTestUser(server.baseUrl, 'CertLocked');
  await makeSubjectWithCourse(8);

  const res = await fetch(`${server.baseUrl}/api/v1/certificates/me`, {
    headers: { Cookie: cookie },
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    status: string;
    remainingCourses: number;
    eligible: boolean;
    subjects: { slug: string; title: string; passed: boolean }[];
  };
  assert.equal(body.status, 'locked');
  assert.equal(body.remainingCourses, 1);
  assert.equal(body.eligible, false);
  assert.equal(body.subjects.length, 1);
  assert.equal(body.subjects[0]!.passed, false);
});
```

Replace the existing `'GET /certificates/me issues and GET /certificates/:id/download streams a PDF once eligible'` test with:

```ts
test('GET /certificates/me reports eligible but does not issue, POST /certificates/claim issues and GET /certificates/:id/download streams a PDF', async () => {
  const { cookie, userId } = await registerTestUser(server.baseUrl, 'CertEligible');
  const course = await makeSubjectWithCourse(8);
  await db.insert(attempts).values({ userId, courseId: course.id, score: 9, submittedAt: new Date() });

  const meRes = await fetch(`${server.baseUrl}/api/v1/certificates/me`, {
    headers: { Cookie: cookie },
  });
  assert.equal(meRes.status, 200);
  const meBody = (await meRes.json()) as { status: string; eligible: boolean };
  assert.equal(meBody.status, 'locked');
  assert.equal(meBody.eligible, true);

  const claimRes = await fetch(`${server.baseUrl}/api/v1/certificates/claim`, {
    method: 'POST',
    headers: { Cookie: cookie },
  });
  assert.equal(claimRes.status, 200);
  const claimBody = (await claimRes.json()) as {
    status: string;
    certificate: { id: string; verificationId: string };
  };
  assert.equal(claimBody.status, 'issued');

  const downloadRes = await fetch(
    `${server.baseUrl}/api/v1/certificates/${claimBody.certificate.id}/download`,
    { headers: { Cookie: cookie } },
  );
  assert.equal(downloadRes.status, 200);
  assert.equal(downloadRes.headers.get('content-type'), 'application/pdf');
  const bytes = await downloadRes.arrayBuffer();
  assert.ok(bytes.byteLength > 0);
});

test('POST /certificates/claim rejects when not yet eligible', async () => {
  const { cookie } = await registerTestUser(server.baseUrl, 'CertNotYet');
  await makeSubjectWithCourse(8);

  const res = await fetch(`${server.baseUrl}/api/v1/certificates/claim`, {
    method: 'POST',
    headers: { Cookie: cookie },
  });
  assert.equal(res.status, 403);
});

test('POST /certificates/claim is idempotent once issued', async () => {
  const { cookie, userId } = await registerTestUser(server.baseUrl, 'CertIdempotent');
  const course = await makeSubjectWithCourse(8);
  await db.insert(attempts).values({ userId, courseId: course.id, score: 9, submittedAt: new Date() });

  const first = await fetch(`${server.baseUrl}/api/v1/certificates/claim`, {
    method: 'POST',
    headers: { Cookie: cookie },
  });
  const firstBody = (await first.json()) as { certificate: { id: string } };

  const second = await fetch(`${server.baseUrl}/api/v1/certificates/claim`, {
    method: 'POST',
    headers: { Cookie: cookie },
  });
  assert.equal(second.status, 200);
  const secondBody = (await second.json()) as { certificate: { id: string } };
  assert.equal(secondBody.certificate.id, firstBody.certificate.id);
});
```

Every other test in this file (`'GET /certificates/:id/download rejects someone else's certificate'`, the two `'verify'` tests) currently relies on `GET /certificates/me` to issue the certificate as a side effect. Update each of those three tests' issuing call from:

```ts
const meRes = await fetch(`${server.baseUrl}/api/v1/certificates/me`, {
  headers: { Cookie: owner.cookie },
});
```

(and the equivalent with `cookie` instead of `owner.cookie` in the verify tests) to:

```ts
const meRes = await fetch(`${server.baseUrl}/api/v1/certificates/claim`, {
  method: 'POST',
  headers: { Cookie: owner.cookie },
});
```

— i.e. swap the URL from `/certificates/me` to `/certificates/claim` and add `method: 'POST'`, keeping everything else (variable names, the rest of the test) unchanged in all three tests.

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --import tsx --env-file=.env.test --test --test-concurrency=1 src/controllers/certificate.controller.test.ts
```
Expected: FAIL — `/certificates/claim` returns 404 (route doesn't exist yet), and the rewritten `GET /certificates/me` test fails because the current controller still auto-issues.

- [ ] **Step 3: Implement the controller split**

Replace the full contents of `backend/src/controllers/certificate.controller.ts` with:

```ts
import type { Request, Response } from 'express';
import { param } from '../lib/http.ts';
import { buildCertificatePdf } from '../lib/certificate-pdf.ts';
import {
  checkAndIssueCertificate,
  findCertificateById,
  findCertificateByUserId,
  findCertificateByVerificationId,
  getEligibilitySummary,
  getSubjectProgress,
} from '../models/certificate.model.ts';
import { findUserById } from '../models/user.model.ts';

function recipientName(user: {
  firstName: string | null;
  lastName: string | null;
  username: string;
}): string {
  const name = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
  return name || user.username;
}

async function lockedStatus(userId: string) {
  const [{ totalCourses, passedCourses, eligible }, subjects] = await Promise.all([
    getEligibilitySummary(userId),
    getSubjectProgress(userId),
  ]);
  return {
    status: 'locked' as const,
    subjects,
    remainingCourses: totalCourses - passedCourses,
    totalCourses,
    eligible,
  };
}

function issuedStatus(certificate: { id: string; verificationId: string; issuedAt: Date }) {
  return {
    status: 'issued' as const,
    certificate: {
      id: certificate.id,
      verificationId: certificate.verificationId,
      issuedAt: certificate.issuedAt,
    },
  };
}

/** Read-only: reports status without issuing. Issuing is POST /certificates/claim. */
export async function getMine(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id;
  const existing = await findCertificateByUserId(userId);
  if (existing) {
    res.json(issuedStatus(existing));
    return;
  }
  res.json(await lockedStatus(userId));
}

export async function claim(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id;
  const issued = await checkAndIssueCertificate(userId);
  if (issued) {
    res.json(issuedStatus(issued));
    return;
  }
  res.status(403).json({ error: 'All subjects are not yet complete' });
}

export async function download(req: Request, res: Response): Promise<void> {
  const certificate = await findCertificateById(param(req, 'id'));
  if (!certificate) {
    res.status(404).json({ error: 'Certificate not found' });
    return;
  }
  if (certificate.userId !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Not your certificate' });
    return;
  }

  const user = await findUserById(certificate.userId);
  if (!user) {
    res.status(404).json({ error: 'Certificate not found' });
    return;
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="liah-ged-certificate-${certificate.verificationId}.pdf"`,
  );

  const doc = buildCertificatePdf({
    recipientName: recipientName(user),
    verificationId: certificate.verificationId,
    issuedAt: certificate.issuedAt,
  });
  doc.pipe(res);
  doc.end();
}

export async function verify(req: Request, res: Response): Promise<void> {
  const certificate = await findCertificateByVerificationId(param(req, 'verificationId'));
  if (!certificate) {
    res.status(404).json({ error: 'Not found' });
    return;
  }

  const user = await findUserById(certificate.userId);
  if (!user) {
    res.status(404).json({ error: 'Not found' });
    return;
  }

  res.json({
    valid: true,
    recipientName: recipientName(user),
    program: 'LIAH High School Diploma Program',
    issuedAt: certificate.issuedAt,
  });
}
```

In `backend/src/routes/certificate.routes.ts`, add the claim route. Replace:

```ts
certificateRouter.get('/certificates/me', requireAuth, certificate.getMine);
certificateRouter.get('/certificates/:id/download', requireAuth, certificate.download);
```

with:

```ts
certificateRouter.get('/certificates/me', requireAuth, certificate.getMine);
certificateRouter.post('/certificates/claim', requireAuth, certificate.claim);
certificateRouter.get('/certificates/:id/download', requireAuth, certificate.download);
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --import tsx --env-file=.env.test --test --test-concurrency=1 src/controllers/certificate.controller.test.ts
```
Expected: all tests PASS.

- [ ] **Step 5: Typecheck and commit**

```bash
cd backend && npm run typecheck && cd ..
git add backend/src/controllers/certificate.controller.ts backend/src/routes/certificate.routes.ts backend/src/controllers/certificate.controller.test.ts
git commit -m "$(cat <<'EOF'
Split certificate status check from issuance

GET /certificates/me is now read-only; a new POST /certificates/claim
performs the actual issuing. Needed so the certificate page can play a
celebratory confetti animation only on an explicit claim, not as a
side effect of a passive status check elsewhere in the app.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Backend — fix the attempt→certificate integration test for the new claim flow

**Files:**
- Modify: `backend/src/controllers/attempt-certificate.controller.test.ts`

**Interfaces:**
- Consumes: `POST /api/v1/certificates/claim` from Task 2.

- [ ] **Step 1: Run the existing test to confirm it now fails**

```bash
cd backend
node --import tsx --env-file=.env.test --test --test-concurrency=1 src/controllers/attempt-certificate.controller.test.ts
```
Expected: FAIL on `'submitting an attempt that completes the last course issues a certificate'` — `GET /certificates/me` now reports `'locked'` (with `eligible: true`) instead of `'issued'`, since it no longer auto-issues.

- [ ] **Step 2: Update the test to claim explicitly**

In `backend/src/controllers/attempt-certificate.controller.test.ts`, replace:

```ts
  const certRes = await fetch(`${server.baseUrl}/api/v1/certificates/me`, {
    headers: { Cookie: cookie },
  });
  const certBody = (await certRes.json()) as { status: string };
  assert.equal(certBody.status, 'issued');
});
```

(the one inside the `'submitting an attempt that completes the last course issues a certificate'` test — the first occurrence of this pattern in the file) with:

```ts
  const certRes = await fetch(`${server.baseUrl}/api/v1/certificates/me`, {
    headers: { Cookie: cookie },
  });
  const certBody = (await certRes.json()) as { status: string; eligible: boolean };
  assert.equal(certBody.status, 'locked');
  assert.equal(certBody.eligible, true);

  const claimRes = await fetch(`${server.baseUrl}/api/v1/certificates/claim`, {
    method: 'POST',
    headers: { Cookie: cookie },
  });
  const claimBody = (await claimRes.json()) as { status: string };
  assert.equal(claimBody.status, 'issued');
});
```

Leave the second test (`'submitting an attempt that does not complete every course leaves the certificate locked'`) unchanged — it only checks the locked/`remainingCourses` shape, which `GET /certificates/me` still reports correctly without issuing.

- [ ] **Step 3: Run tests to verify they pass**

```bash
node --import tsx --env-file=.env.test --test --test-concurrency=1 src/controllers/attempt-certificate.controller.test.ts
```
Expected: both tests PASS.

- [ ] **Step 4: Run the full backend test suite and commit**

```bash
npm run test
cd ..
git add backend/src/controllers/attempt-certificate.controller.test.ts
git commit -m "$(cat <<'EOF'
Update attempt-to-certificate test for the explicit claim step

GET /certificates/me no longer issues as a side effect (Task 2); this
integration test now claims explicitly before asserting 'issued'.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```
Expected: full suite PASSES (all `backend/src/**/*.test.ts` files).

---

## Task 4: Frontend — add canvas-confetti and update the certificates API client

**Files:**
- Modify: `frontend/package.json` (via `npm install`)
- Modify: `frontend/src/certificates/api.ts`

**Interfaces:**
- Produces: `export type SubjectProgress = { slug: string; title: string; passed: boolean }`, updated `export type CertificateStatus` (locked variant gains `subjects: SubjectProgress[]`, `eligible: boolean`; `remainingCourses`/`totalCourses` unchanged), and `certificatesApi.claim(): Promise<CertificateStatus>` from `frontend/src/certificates/api.ts`. These match the backend shapes from Task 2 exactly.

- [ ] **Step 1: Install the dependency**

```bash
npm install canvas-confetti -w frontend
npm install --save-dev @types/canvas-confetti -w frontend
```

- [ ] **Step 2: Update the API client**

Replace the full contents of `frontend/src/certificates/api.ts` with:

```ts
import { request } from '../lib/apiClient';

export type SubjectProgress = { slug: string; title: string; passed: boolean };

export type CertificateStatus =
  | {
      status: 'locked';
      subjects: SubjectProgress[];
      remainingCourses: number;
      totalCourses: number;
      eligible: boolean;
    }
  | {
      status: 'issued';
      certificate: { id: string; verificationId: string; issuedAt: string };
    };

export const certificatesApi = {
  getMine: () => request<CertificateStatus>('/certificates/me'),
  claim: () => request<CertificateStatus>('/certificates/claim', { method: 'POST' }),
  downloadUrl: (certificateId: string) => `/api/v1/certificates/${certificateId}/download`,
};
```

- [ ] **Step 3: Typecheck**

```bash
cd frontend && npm run build && cd ..
```
Expected: fails at this point only if `CertificateCard.tsx` (not yet updated) references the old shape — proceed to Task 6 if so; otherwise expect it to succeed since nothing else references `CertificateStatus`'s locked fields yet besides `CertificateCard`, which Task 6 updates. If the build fails here due to `CertificateCard.tsx`, that's expected — leave it, it's fixed in Task 6, and do not commit until Task 6 is done. Re-run this exact command at the end of Task 6 instead.

- [ ] **Step 4: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/src/certificates/api.ts
git commit -m "$(cat <<'EOF'
Add canvas-confetti and update certificate API client

Locked status now carries per-subject detail and an eligible flag;
adds the claim() call for the new explicit claim endpoint.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Frontend — CertificateFace component (on-page certificate preview)

**Files:**
- Create: `frontend/src/certificates/CertificateFace.tsx`
- Create: `frontend/src/certificates/CertificateFace.test.tsx`
- Modify: `frontend/src/App.css`

**Interfaces:**
- Consumes: nothing from other new files — pure presentational component.
- Produces: `export function CertificateFace({ recipientName, verificationId, issuedAt }: { recipientName: string; verificationId: string; issuedAt: string }): JSX.Element` from `frontend/src/certificates/CertificateFace.tsx`. Used by `CertificatePage` in Task 7.

- [ ] **Step 1: Write the failing test**

Create `frontend/src/certificates/CertificateFace.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { CertificateFace } from './CertificateFace';

describe('CertificateFace', () => {
  test('renders the recipient name, program, and verification id', () => {
    render(
      <CertificateFace
        recipientName="Jordan A. Rivera"
        verificationId="LH-4F2A-9K31"
        issuedAt="2026-12-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText('Jordan A. Rivera')).toBeInTheDocument();
    expect(screen.getByText('LIAH High School Diploma Program')).toBeInTheDocument();
    expect(screen.getByText(/LH-4F2A-9K31/)).toBeInTheDocument();
  });

  test('formats the issued date as YYYY-MM-DD', () => {
    render(
      <CertificateFace
        recipientName="Jordan A. Rivera"
        verificationId="LH-4F2A-9K31"
        issuedAt="2026-12-01T18:30:00.000Z"
      />,
    );
    expect(screen.getByText(/2026-12-01/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd frontend && npx vitest run src/certificates/CertificateFace.test.tsx
```
Expected: FAIL — `CertificateFace.tsx` doesn't exist yet (module not found).

- [ ] **Step 3: Implement the component**

Create `frontend/src/certificates/CertificateFace.tsx`:

```tsx
export function CertificateFace({
  recipientName,
  verificationId,
  issuedAt,
}: {
  recipientName: string;
  verificationId: string;
  issuedAt: string;
}) {
  const issuedDate = new Date(issuedAt).toISOString().slice(0, 10);

  return (
    <div className="cert-face">
      <div className="cert-face-inner">
        <span className="cert-face-seal" aria-hidden="true">
          LH
        </span>
        <p className="cert-face-kicker">Certificate of Completion</p>
        <p className="cert-face-line">This certifies that</p>
        <p className="cert-face-name">{recipientName}</p>
        <p className="cert-face-line">has fulfilled all requirements of the</p>
        <p className="cert-face-program">LIAH High School Diploma Program</p>
        <p className="cert-face-footer">
          Issued {issuedDate} · Verification ID: {verificationId}
        </p>
      </div>
    </div>
  );
}
```

Append this CSS to the end of `frontend/src/App.css` (the file currently ends at the `.cert-card-download` rule):

```css
.cert-face {
  width: 100%;
  max-width: 32rem;
  aspect-ratio: 1.414 / 1;
  margin: 0 auto;
  box-sizing: border-box;
  padding: 0.75rem;
  border: 3px solid var(--text-h);
  background: var(--bg);
}

.cert-face-inner {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 1rem;
  border: 1px solid var(--accent);
  text-align: center;
  font-family: var(--heading);
  color: var(--text-h);
}

.cert-face-seal {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  margin-bottom: 0.25rem;
  border-radius: 50%;
  border: 2px solid var(--accent);
  color: var(--accent);
  font-weight: 700;
  font-size: 1rem;
}

.cert-face-kicker {
  margin: 0;
  font-size: 0.7rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.cert-face-line {
  margin: 0;
  font-size: 0.8rem;
}

.cert-face-name {
  margin: 0.2rem 0;
  font-size: 1.5rem;
  font-weight: 700;
}

.cert-face-program {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 700;
}

.cert-face-footer {
  margin-top: 0.5rem;
  font-size: 0.65rem;
  font-family: var(--sans);
  color: var(--text);
  opacity: 0.75;
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run src/certificates/CertificateFace.test.tsx
```
Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
cd ..
git add frontend/src/certificates/CertificateFace.tsx frontend/src/certificates/CertificateFace.test.tsx frontend/src/App.css
git commit -m "$(cat <<'EOF'
Add CertificateFace on-page certificate preview component

Matches the navy/gold double-border look of the existing PDFKit
certificate, hand-kept in sync rather than sharing a renderer.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Frontend — simplify CertificateCard to a teaser linking to /certificate

**Files:**
- Modify: `frontend/src/certificates/CertificateCard.tsx`
- Modify: `frontend/src/certificates/CertificateCard.test.tsx`
- Modify: `frontend/src/App.css`

**Interfaces:**
- Consumes: `CertificateStatus` type from Task 4's updated `frontend/src/certificates/api.ts`.
- Produces: `CertificateCard` now renders a `<Link to="/certificate">` for both states (no download link, no claim action) — unchanged export name/signature `CertificateCard({ status }: { status: CertificateStatus })`.

- [ ] **Step 1: Write the failing test**

Replace the full contents of `frontend/src/certificates/CertificateCard.test.tsx` with:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, test } from 'vitest';
import { CertificateCard } from './CertificateCard';

function renderCard(status: Parameters<typeof CertificateCard>[0]['status']) {
  return render(
    <MemoryRouter>
      <CertificateCard status={status} />
    </MemoryRouter>,
  );
}

describe('CertificateCard', () => {
  test('shows subject progress and links to /certificate when locked', () => {
    renderCard({
      status: 'locked',
      subjects: [
        { slug: 'math', title: 'Math', passed: true },
        { slug: 'science', title: 'Science', passed: false },
      ],
      remainingCourses: 2,
      totalCourses: 6,
      eligible: false,
    });
    expect(screen.getByText(/1 of 2 subjects complete/i)).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/certificate');
  });

  test('shows an earned message and links to /certificate when issued', () => {
    renderCard({
      status: 'issued',
      certificate: { id: 'abc123', verificationId: 'LH-ABCD-1234', issuedAt: '2026-11-18T00:00:00.000Z' },
    });
    expect(screen.getByText(/certificate earned/i)).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/certificate');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd frontend && npx vitest run src/certificates/CertificateCard.test.tsx
```
Expected: FAIL — current component renders a `cert-card-download` anchor with a different href and doesn't render "subjects complete" or "certificate earned" text.

- [ ] **Step 3: Implement the simplified component**

Replace the full contents of `frontend/src/certificates/CertificateCard.tsx` with:

```tsx
import { Link } from 'react-router';
import type { CertificateStatus } from './api';

export function CertificateCard({ status }: { status: CertificateStatus }) {
  if (status.status === 'issued') {
    return (
      <Link to="/certificate" className="cert-card cert-card-issued">
        <span className="brand-seal cert-card-seal" aria-hidden="true">
          LH
        </span>
        <div>
          <h3>Diploma Certificate</h3>
          <p>Certificate earned — view your certificate.</p>
        </div>
      </Link>
    );
  }

  const passed = status.subjects.filter((s) => s.passed).length;
  const total = status.subjects.length;

  return (
    <Link to="/certificate" className="cert-card cert-card-locked">
      <span className="brand-seal cert-card-seal" aria-hidden="true">
        LH
      </span>
      <div>
        <h3>Diploma Certificate</h3>
        <p>
          {passed} of {total} subjects complete — view your certificate.
        </p>
      </div>
    </Link>
  );
}
```

In `frontend/src/App.css`, replace the `.cert-card` rule (making it behave correctly as an `<a>`) from:

```css
.cert-card {
  display: flex;
  align-items: flex-start;
  gap: 1rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1.1rem 1.25rem;
  margin: 1.25rem 0;
  background: var(--surface);
}
```

to:

```css
.cert-card {
  display: flex;
  align-items: flex-start;
  gap: 1rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1.1rem 1.25rem;
  margin: 1.25rem 0;
  background: var(--surface);
  color: inherit;
  text-decoration: none;
}

.cert-card:hover {
  border-color: var(--accent-border);
}
```

And delete the now-unused `.cert-card-download` rule entirely (it was the last rule in the file before Task 5 appended the `.cert-face*` rules):

```css
.cert-card-download {
  display: inline-block;
  background: var(--accent);
  color: var(--on-accent);
  border: none;
  border-radius: 3px;
  padding: 0.5rem 1rem;
  font-size: 0.85rem;
  font-weight: 600;
  text-decoration: none;
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run src/certificates/CertificateCard.test.tsx
```
Expected: both tests PASS.

- [ ] **Step 5: Finish the typecheck deferred from Task 4, then commit**

```bash
npm run build
cd ..
git add frontend/src/certificates/CertificateCard.tsx frontend/src/certificates/CertificateCard.test.tsx frontend/src/App.css
git commit -m "$(cat <<'EOF'
Simplify CertificateCard to a teaser linking to /certificate

Claiming and downloading now happen on the dedicated certificate
page; this card is a read-only status summary again.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: Frontend — CertificatePage (locked / eligible / issued states, claim, confetti)

**Files:**
- Create: `frontend/src/pages/CertificatePage.tsx`
- Create: `frontend/src/pages/CertificatePage.test.tsx`
- Modify: `frontend/src/App.css`

**Interfaces:**
- Consumes: `certificatesApi.getMine()`, `certificatesApi.claim()`, `certificatesApi.downloadUrl(id)`, `type CertificateStatus` from `../certificates/api` (Task 4); `CertificateFace` from `../certificates/CertificateFace` (Task 5); `confetti` default export from `canvas-confetti` (Task 4).
- Produces: `export function CertificatePage(): JSX.Element`, mounted at route `/certificate` in Task 8.

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/pages/CertificatePage.test.tsx`:

```tsx
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { CertificatePage } from './CertificatePage';

const getMine = vi.fn();
const claim = vi.fn();
const confettiMock = vi.fn();

vi.mock('../certificates/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../certificates/api')>();
  return {
    ...actual,
    certificatesApi: {
      ...actual.certificatesApi,
      getMine: () => getMine(),
      claim: () => claim(),
    },
  };
});

vi.mock('canvas-confetti', () => ({
  default: (...args: unknown[]) => confettiMock(...args),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <CertificatePage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getMine.mockReset();
  claim.mockReset();
  confettiMock.mockReset();
});

describe('CertificatePage', () => {
  test('shows the locked checklist when not eligible', async () => {
    getMine.mockResolvedValue({
      status: 'locked',
      subjects: [
        { slug: 'math', title: 'Math', passed: true },
        { slug: 'science', title: 'Science', passed: false },
      ],
      remainingCourses: 3,
      totalCourses: 6,
      eligible: false,
    });
    renderPage();

    expect(await screen.findByText('Math')).toBeInTheDocument();
    expect(screen.getByText('Science')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /claim/i })).not.toBeInTheDocument();
  });

  test('shows a claim button when eligible but not yet issued', async () => {
    getMine.mockResolvedValue({
      status: 'locked',
      subjects: [{ slug: 'math', title: 'Math', passed: true }],
      remainingCourses: 0,
      totalCourses: 1,
      eligible: true,
    });
    renderPage();

    expect(await screen.findByRole('button', { name: /claim your certificate/i })).toBeInTheDocument();
  });

  test('claiming fires confetti once and shows the certificate', async () => {
    const user = userEvent.setup();
    getMine.mockResolvedValue({
      status: 'locked',
      subjects: [{ slug: 'math', title: 'Math', passed: true }],
      remainingCourses: 0,
      totalCourses: 1,
      eligible: true,
    });
    claim.mockResolvedValue({
      status: 'issued',
      certificate: { id: 'abc123', verificationId: 'LH-ABCD-1234', issuedAt: '2026-12-01T00:00:00.000Z' },
    });
    renderPage();

    const button = await screen.findByRole('button', { name: /claim your certificate/i });
    await user.click(button);

    await waitFor(() => expect(confettiMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('LIAH High School Diploma Program')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /download pdf/i })).toHaveAttribute(
      'href',
      '/api/v1/certificates/abc123/download',
    );
  });

  test('shows the certificate without re-firing confetti on a normal visit when already issued', async () => {
    getMine.mockResolvedValue({
      status: 'issued',
      certificate: { id: 'abc123', verificationId: 'LH-ABCD-1234', issuedAt: '2026-12-01T00:00:00.000Z' },
    });
    renderPage();

    expect(await screen.findByText('LIAH High School Diploma Program')).toBeInTheDocument();
    expect(confettiMock).not.toHaveBeenCalled();
  });

  test('a claim failure shows an inline error and does not fire confetti', async () => {
    const user = userEvent.setup();
    getMine.mockResolvedValue({
      status: 'locked',
      subjects: [{ slug: 'math', title: 'Math', passed: true }],
      remainingCourses: 0,
      totalCourses: 1,
      eligible: true,
    });
    claim.mockRejectedValue(new Error('All subjects are not yet complete'));
    renderPage();

    const button = await screen.findByRole('button', { name: /claim your certificate/i });
    await user.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent('All subjects are not yet complete');
    expect(confettiMock).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd frontend && npx vitest run src/pages/CertificatePage.test.tsx
```
Expected: FAIL — `CertificatePage.tsx` doesn't exist yet.

- [ ] **Step 3: Implement the page**

Create `frontend/src/pages/CertificatePage.tsx`. It reads the signed-in user via `useAuth()` to build the recipient name for the on-page preview:

```tsx
import { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { useAuth } from '../auth/useAuth';
import { certificatesApi, type CertificateStatus } from '../certificates/api';
import { CertificateFace } from '../certificates/CertificateFace';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; status: CertificateStatus }
  | { kind: 'error'; message: string };

export function CertificatePage() {
  const { user } = useAuth();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const status = await certificatesApi.getMine();
        if (!cancelled) setState({ kind: 'ready', status });
      } catch (err) {
        if (!cancelled) {
          setState({
            kind: 'error',
            message: err instanceof Error ? err.message : 'Could not load your certificate',
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleClaim() {
    setClaiming(true);
    setClaimError(null);
    try {
      const status = await certificatesApi.claim();
      setState({ kind: 'ready', status });
      if (status.status === 'issued') {
        confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 } });
      }
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Could not claim your certificate');
    } finally {
      setClaiming(false);
    }
  }

  if (state.kind === 'loading') {
    return <div className="auth-loading">Loading your certificate…</div>;
  }
  if (state.kind === 'error') {
    return (
      <p role="alert" className="auth-error">
        {state.message}
      </p>
    );
  }

  const { status } = state;
  const recipientName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || user?.username || '';

  return (
    <div className="course-list certificate-page">
      <h1>My Certificate</h1>

      {claimError && (
        <p role="alert" className="auth-error">
          {claimError}
        </p>
      )}

      {status.status === 'issued' ? (
        <div className="certificate-issued">
          <CertificateFace
            recipientName={recipientName}
            verificationId={status.certificate.verificationId}
            issuedAt={status.certificate.issuedAt}
          />
          <a className="cert-claim-button" href={certificatesApi.downloadUrl(status.certificate.id)}>
            Download PDF
          </a>
        </div>
      ) : status.eligible ? (
        <div className="certificate-eligible">
          <p className="certificate-lead">You did it! All subjects are complete.</p>
          <button
            type="button"
            className="cert-claim-button"
            onClick={() => void handleClaim()}
            disabled={claiming}
            aria-busy={claiming}
          >
            {claiming ? 'Claiming…' : 'Claim your certificate'}
          </button>
        </div>
      ) : (
        <div className="certificate-locked">
          <p className="certificate-lead">Complete all subjects to unlock your certificate.</p>
          <ul className="certificate-subject-list">
            {status.subjects.map((s) => (
              <li key={s.slug} className={s.passed ? 'passed' : 'pending'}>
                <span aria-hidden="true">{s.passed ? '✓' : '○'}</span> {s.title}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
```

`useAuth()` requires an `<AuthProvider>` ancestor. The test file's `renderPage()` wraps only in `<MemoryRouter>` — add `AuthProvider` there too. Update `frontend/src/pages/CertificatePage.test.tsx`'s imports and `renderPage` function:

```tsx
import { AuthProvider } from '../auth/AuthProvider';
```

and change:

```tsx
function renderPage() {
  return render(
    <MemoryRouter>
      <CertificatePage />
    </MemoryRouter>,
  );
}
```

to:

```tsx
function renderPage() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <CertificatePage />
      </AuthProvider>
    </MemoryRouter>,
  );
}
```

`AuthProvider` calls `authApi.me()` on mount, which hits the real `request()`/`fetch` — in jsdom with no server this rejects, which `AuthProvider` already handles gracefully (treats any non-401 error as loggable-but-non-fatal and still sets `loading: false`, `user: null`). That's fine here: `recipientName` falls back to `''` when `user` is `null`, and none of the five tests above assert on the rendered name, only on the program title, subject checklist, and button/error text — so no further mocking is needed.

Now add the CSS referenced by this page. Append to the end of `frontend/src/App.css` (after the `.cert-face-footer` rule added in Task 5):

```css
.certificate-page {
  text-align: center;
}

.certificate-lead {
  font-size: 1rem;
  margin: 0 0 1.25rem;
}

.certificate-subject-list {
  list-style: none;
  margin: 0 auto;
  padding: 0;
  max-width: 20rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  text-align: left;
}

.certificate-subject-list li {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.95rem;
}

.certificate-subject-list li.passed {
  color: var(--success);
}

.certificate-subject-list li.pending {
  opacity: 0.6;
}

.certificate-issued {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.25rem;
}

.cert-claim-button {
  display: inline-block;
  padding: 0.65rem 1.5rem;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  color: var(--on-accent);
  background: var(--accent);
  border: 1px solid transparent;
  border-radius: 0.5rem;
  text-decoration: none;
  box-shadow: var(--shadow);
}

.cert-claim-button:hover:not(:disabled) {
  filter: brightness(1.08);
}

.cert-claim-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run src/pages/CertificatePage.test.tsx
```
Expected: all 5 tests PASS.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run build
cd ..
git add frontend/src/pages/CertificatePage.tsx frontend/src/pages/CertificatePage.test.tsx frontend/src/App.css
git commit -m "$(cat <<'EOF'
Add CertificatePage with locked/eligible/issued states and confetti

Confetti fires once, client-side, only on a successful explicit claim
— not on every visit to an already-issued certificate.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: Frontend — wire up routing and the sidebar nav link

**Files:**
- Modify: `frontend/src/router.tsx`
- Modify: `frontend/src/shell/SidebarNav.tsx`
- Modify: `frontend/src/shell/icons.tsx`

**Interfaces:**
- Consumes: `CertificatePage` from `./pages/CertificatePage` (Task 7).
- Produces: route `/certificate` reachable inside the authenticated `AppShell` layout; a permanent "Certificate" sidebar nav item linking to it.

- [ ] **Step 1: Add the AwardIcon**

In `frontend/src/shell/icons.tsx`, add this function after `ChartIcon` (keeps related nav icons grouped):

```tsx
export function AwardIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="9" r="5.5" />
      <path d="M8.5 13.5L7 21l5-2.5L17 21l-1.5-7.5" />
    </svg>
  );
}
```

- [ ] **Step 2: Add the route**

In `frontend/src/router.tsx`, add the import alongside the other page imports (alphabetical, so between `CourseContentPage` and `MasteringGedTestPage`):

```tsx
import { CertificatePage } from './pages/CertificatePage';
```

Add the route inside the authenticated `<AppShell>` route group, alongside `/progress` (right after it):

```tsx
<Route path="/progress" element={<ProgressPage />} />
<Route path="/certificate" element={<CertificatePage />} />
```

- [ ] **Step 3: Add the sidebar nav link**

In `frontend/src/shell/SidebarNav.tsx`, update the icon import:

```tsx
import { BookIcon, ChartIcon, ChevronRightIcon, ClipboardIcon, SubjectIcon } from './icons';
```

to:

```tsx
import { AwardIcon, BookIcon, ChartIcon, ChevronRightIcon, ClipboardIcon, SubjectIcon } from './icons';
```

Add the nav item right after the "My Progress" `<li>`:

```tsx
<li>
  <NavLink to="/progress" onClick={onNavigate} className={itemClass}>
    <ChartIcon className="nav-icon" />
    <span className="nav-label">My Progress</span>
  </NavLink>
</li>

<li>
  <NavLink to="/certificate" onClick={onNavigate} className={itemClass}>
    <AwardIcon className="nav-icon" />
    <span className="nav-label">Certificate</span>
  </NavLink>
</li>
```

- [ ] **Step 4: Manual verification**

Start the dev servers and confirm the route and nav link work:

```bash
npm run dev
```

In a browser, sign in, confirm "Certificate" appears in the sidebar at all times, click it, and confirm `/certificate` renders the locked state for an account with incomplete subjects (or the eligible/issued state for a fully-passed test account). For a fully-passed account, click "Claim your certificate", confirm confetti plays once, then click "Download PDF" and compare the downloaded PDF side by side with the on-page `CertificateFace` preview — per the design spec, these are two hand-matched implementations (not a shared renderer), so adjust either's spacing/sizing in this step only if they read as visually inconsistent. Stop the dev server (Ctrl+C) when done.

- [ ] **Step 5: Typecheck, full test suites, and commit**

```bash
cd frontend && npm run build && npm test && cd ../backend && npm run typecheck && npm run test && cd ..
git add frontend/src/router.tsx frontend/src/shell/SidebarNav.tsx frontend/src/shell/icons.tsx
git commit -m "$(cat <<'EOF'
Wire up /certificate route and permanent sidebar nav link

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

Expected: both full test suites (`backend/src/**/*.test.ts` and `frontend/src/**/*.test.{ts,tsx}`) PASS, and both `npm run typecheck -w backend` / `npm run build -w frontend` succeed.

---

## Out of scope (per the design spec)

- Changing `getEligibilitySummary`'s all-active-courses definition of "complete."
- Per-subject certificates.
- Social sharing, email delivery, print-specific optimizations beyond the existing PDF download.
- Admin-side certificate management/revocation UI.
