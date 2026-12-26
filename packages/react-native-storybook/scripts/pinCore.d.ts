/** Types for pinCore.js. Not published: neither is the script. */
import type { ReadStoredFile } from './storedCore';

export function pinCore(options: {
  fingerprint: string;
  readStoredFile: ReadStoredFile;
  pinFile?: string;
}): Promise<unknown>;
