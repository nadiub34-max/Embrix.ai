export const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB
export const INLINE_PDF_THRESHOLD_BYTES = 14 * 1024 * 1024; // Inline base64 up to ~14 MB (~19 MB encoded); larger uses Gemini Files API
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export type SupportedAttachmentKind = 'pdf' | 'image';
export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export interface DetectedAttachment {
  kind: SupportedAttachmentKind;
  mimeType: 'application/pdf' | SupportedImageMime;
}

export function sanitizeFilename(name: string): string {
  const base = (name || '').split(/[/\\]/).pop() || 'attachment';
  const cleaned = base.replace(/[\r\n\t]/g, ' ').trim();
  return cleaned.slice(0, 120) || 'attachment';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function detectExtensionKind(
  filename: string,
  mimeType: string
): DetectedAttachment | null {
  const lowerName = (filename || '').toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();

  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return { kind: 'pdf', mimeType: 'application/pdf' };
  }
  if (
    lowerMime === 'image/jpeg' ||
    lowerMime === 'image/jpg' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg')
  ) {
    return { kind: 'image', mimeType: 'image/jpeg' };
  }
  if (lowerMime === 'image/png' || lowerName.endsWith('.png')) {
    return { kind: 'image', mimeType: 'image/png' };
  }
  if (lowerMime === 'image/webp' || lowerName.endsWith('.webp')) {
    return { kind: 'image', mimeType: 'image/webp' };
  }
  return null;
}

export function verifyMagicBytes(
  bytes: Uint8Array,
  expected: DetectedAttachment
): boolean {
  if (expected.kind === 'pdf') {
    if (bytes.byteLength < 5) return false;
    return (
      bytes[0] === 0x25 && // %
      bytes[1] === 0x50 && // P
      bytes[2] === 0x44 && // D
      bytes[3] === 0x46 && // F
      bytes[4] === 0x2d // -
    );
  }

  if (expected.mimeType === 'image/jpeg') {
    return bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (expected.mimeType === 'image/png') {
    return (
      bytes.byteLength >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (expected.mimeType === 'image/webp') {
    if (bytes.byteLength < 12) return false;
    const isRiff =
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    const isWebp =
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    return isRiff && isWebp;
  }

  return false;
}

export function validateAttachmentUpload(params: {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
}):
  | { ok: true; kind: SupportedAttachmentKind; mimeType: DetectedAttachment['mimeType']; filename: string }
  | { ok: false; status: number; error: string } {
  const detected = detectExtensionKind(params.filename, params.mimeType);
  if (!detected) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported file type. Upload a PDF (.pdf) or an image (.jpg, .jpeg, .png, .webp).',
    };
  }

  if (detected.kind === 'pdf' && params.bytes.byteLength > MAX_PDF_BYTES) {
    return {
      ok: false,
      status: 413,
      error: `PDF file is too large (${formatFileSize(params.bytes.byteLength)}). Maximum supported size is 25 MB.`,
    };
  }

  if (detected.kind === 'image' && params.bytes.byteLength > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      status: 413,
      error: `Image file is too large (${formatFileSize(params.bytes.byteLength)}). Maximum supported image size is 10 MB.`,
    };
  }

  if (params.bytes.byteLength === 0) {
    return { ok: false, status: 400, error: 'The uploaded file appears to be empty.' };
  }

  if (!verifyMagicBytes(params.bytes, detected)) {
    return {
      ok: false,
      status: 400,
      error:
        detected.kind === 'pdf'
          ? 'The uploaded file does not appear to be a valid PDF document.'
          : 'The uploaded file does not match a valid JPG, PNG, or WEBP image.',
    };
  }

  return {
    ok: true,
    kind: detected.kind,
    mimeType: detected.mimeType,
    filename: sanitizeFilename(params.filename),
  };
}
