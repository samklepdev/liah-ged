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
