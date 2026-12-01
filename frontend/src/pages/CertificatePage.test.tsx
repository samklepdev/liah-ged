import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '../auth/AuthProvider';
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
      <AuthProvider>
        <CertificatePage />
      </AuthProvider>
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
