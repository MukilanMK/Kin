import crypto from 'crypto';
import { createLocalStorageDriver } from './localDriver.js';

export const ALLOWED_MIME_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

export function getMaxUploadBytes() {
  const mb = Number(process.env.MAX_UPLOAD_MB || 5);
  const safeMb = Number.isFinite(mb) && mb > 0 ? mb : 5;
  return safeMb * 1024 * 1024;
}

/**
 * Lightweight magic-byte check to ensure file content matches declared MIME type.
 */
export function matchesMagicBytes(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  switch (mimeType) {
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return buffer.length >= 8
        && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    case 'image/gif':
      return buffer.subarray(0, 4).toString('ascii') === 'GIF8';
    case 'image/webp':
      return buffer.length >= 12
        && buffer.subarray(0, 4).toString('ascii') === 'RIFF'
        && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'application/pdf':
      return buffer.subarray(0, 4).toString('ascii') === '%PDF';
    default:
      return false;
  }
}

export function generateSafeStorageKey(mimeType) {
  const ext = ALLOWED_MIME_TYPES[mimeType];
  if (!ext) throw new Error(`Unsupported MIME type: ${mimeType}`);
  return `${crypto.randomUUID()}${ext}`;
}

export function getStorageDriver() {
  const driverName = (process.env.STORAGE_DRIVER || 'local').toLowerCase();
  if (driverName === 'local') {
    return createLocalStorageDriver();
  }
  if (driverName === 's3' || driverName === 'cloudinary') {
    // TODO: Implement S3/Cloudinary SDK client when production credentials are configured
    throw new Error(`Storage driver "${driverName}" requires production credentials/adapter setup`);
  }
  throw new Error(`Unknown STORAGE_DRIVER: ${driverName}`);
}
