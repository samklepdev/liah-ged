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
