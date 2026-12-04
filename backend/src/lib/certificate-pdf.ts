import PDFDocument from 'pdfkit';
import { LIAH_LOGO_NO_TEXT_BASE64 } from '../assets/liah-logo-no-text.ts';

export type CertificatePdfData = {
  recipientName: string;
  verificationId: string;
  issuedAt: Date;
};

const NAVY = '#152542';
const GOLD = '#9c7a2e';
const SUBTEXT = '#5a6378';

// Natural pixel size of the source PNG — used to scale the watermark
// without distorting it (pdfkit only auto-preserves aspect ratio when a
// single dimension is given, and here we need to derive both from a target
// height).
const LOGO_ASPECT_RATIO = 249 / 362;

// Content block layout, in points, relative to a shared `contentTop` which
// is solved below to vertically center the whole block on the page. Keep
// these as relative offsets from each other (not from the page) so the
// block centers as a unit regardless of page size.
const SEAL_OFFSET = 70;
const SEAL_RADIUS = 28;
const TITLE_OFFSET = 125;
const SUBTITLE_OFFSET = 155;
const NAME_OFFSET = 180;
const FULFILLED_OFFSET = 228;
const DIPLOMA_OFFSET = 248;
const FOOTER_OFFSET = 292;
const CONTENT_TOP_EDGE = SEAL_OFFSET - SEAL_RADIUS;
const CONTENT_BOTTOM_EDGE = FOOTER_OFFSET + 12; // footer text's approximate line height

/**
 * Draws the certificate onto a new landscape A4 document and returns it
 * unended. The caller pipes it to a destination and calls `.end()` — kept
 * separate so the same document can be streamed to an HTTP response.
 */
export function buildCertificatePdf({
  recipientName,
  verificationId,
  issuedAt,
}: CertificatePdfData): PDFKit.PDFDocument {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
  const { width, height } = doc.page;
  const margin = 36;

  const contentHeight = CONTENT_BOTTOM_EDGE - CONTENT_TOP_EDGE;
  const contentTop = (height - contentHeight) / 2 - CONTENT_TOP_EDGE;

  // Faint background watermark — drawn first so the border and text render
  // cleanly on top of it.
  const logoHeight = height * 0.64;
  const logoWidth = logoHeight * LOGO_ASPECT_RATIO;
  doc
    .opacity(0.07)
    .image(Buffer.from(LIAH_LOGO_NO_TEXT_BASE64, 'base64'), (width - logoWidth) / 2, (height - logoHeight) / 2, {
      width: logoWidth,
      height: logoHeight,
    })
    .opacity(1);

  doc
    .rect(margin, margin, width - margin * 2, height - margin * 2)
    .lineWidth(3)
    .stroke(NAVY);
  doc
    .rect(margin + 14, margin + 14, width - (margin + 14) * 2, height - (margin + 14) * 2)
    .lineWidth(1)
    .stroke(GOLD);

  const sealCenterY = contentTop + SEAL_OFFSET;
  const sealWidth = 56;
  const sealFontSize = 20;
  doc.circle(width / 2, sealCenterY, SEAL_RADIUS).lineWidth(2).stroke(GOLD);
  doc
    .fillColor(GOLD)
    .font('Times-Bold')
    .fontSize(sealFontSize)
    // "LH" has no descenders, so PDFKit's full line height (which reserves
    // descender space below the baseline) sits the glyphs noticeably above
    // the circle's true center. Measured against the rendered glyph bounds
    // (see git history) rather than derived from font metrics directly.
    .text('LH', width / 2 - sealWidth / 2, sealCenterY - sealFontSize * 0.33, {
      width: sealWidth,
      align: 'center',
    });

  doc
    .fillColor(NAVY)
    .font('Times-Roman')
    .fontSize(12)
    .text('CERTIFICATE OF COMPLETION', 0, contentTop + TITLE_OFFSET, { align: 'center' });

  doc
    .fillColor(NAVY)
    .font('Times-Roman')
    .fontSize(14)
    .text('This certifies that', 0, contentTop + SUBTITLE_OFFSET, { align: 'center' });

  doc
    .fillColor(NAVY)
    .font('Times-Bold')
    .fontSize(30)
    .text(recipientName, 0, contentTop + NAME_OFFSET, { align: 'center' });

  doc
    .fillColor(NAVY)
    .font('Times-Roman')
    .fontSize(14)
    .text('has fulfilled all requirements of the', 0, contentTop + FULFILLED_OFFSET, { align: 'center' });

  doc
    .fillColor(NAVY)
    .font('Times-Bold')
    .fontSize(14)
    .text('LIAH High School Diploma Program', 0, contentTop + DIPLOMA_OFFSET, { align: 'center' });

  doc
    .fillColor(SUBTEXT)
    .font('Times-Roman')
    .fontSize(10)
    .text(
      `Issued ${issuedAt.toISOString().slice(0, 10)}  ·  Verification ID: ${verificationId}`,
      0,
      contentTop + FOOTER_OFFSET,
      { align: 'center' },
    );

  return doc;
}
