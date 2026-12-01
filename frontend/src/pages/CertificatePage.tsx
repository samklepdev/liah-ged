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
