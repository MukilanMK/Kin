import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UPLOAD_DIR = path.resolve(__dirname, '../../uploads');

export function createLocalStorageDriver(baseDir = process.env.LOCAL_UPLOAD_DIR || DEFAULT_UPLOAD_DIR) {
  function safePath(storageKey) {
    // Strip any path traversal; storageKey is a flat UUID+ext filename
    const base = path.basename(storageKey);
    const full = path.resolve(baseDir, base);
    if (!full.startsWith(path.resolve(baseDir))) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  return {
    name: 'local',
    async save({ storageKey, buffer }) {
      await fs.mkdir(baseDir, { recursive: true });
      const target = safePath(storageKey);
      await fs.writeFile(target, buffer);
      return { storageKey };
    },
    async read({ storageKey }) {
      const target = safePath(storageKey);
      return fs.readFile(target);
    },
    async remove({ storageKey }) {
      const target = safePath(storageKey);
      await fs.rm(target, { force: true });
    },
  };
}
