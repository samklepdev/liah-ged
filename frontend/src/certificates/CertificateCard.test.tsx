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
