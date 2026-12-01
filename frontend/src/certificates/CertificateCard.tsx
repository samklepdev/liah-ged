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
