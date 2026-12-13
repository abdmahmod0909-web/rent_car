import { BadRequestException } from '@nestjs/common';

export type DetectedFile = { mime: string; ext: string };

/** Detect the real type from magic bytes (never trust the client-supplied mimetype). */
export function sniff(buf: Buffer): DetectedFile | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (buf.length >= 5 && buf.subarray(0, 5).toString() === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

export function requireFile(file: Express.Multer.File | undefined, allow: 'image' | 'image-or-pdf'): DetectedFile & { buffer: Buffer } {
  if (!file?.buffer?.length) throw new BadRequestException('File is required');
  const t = sniff(file.buffer);
  const ok = t && (t.mime.startsWith('image/') || (allow === 'image-or-pdf' && t.mime === 'application/pdf'));
  if (!t || !ok) {
    throw new BadRequestException(allow === 'image' ? 'Only JPEG, PNG or WebP images are allowed' : 'Only JPEG, PNG, WebP or PDF files are allowed');
  }
  return { ...t, buffer: file.buffer };
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
