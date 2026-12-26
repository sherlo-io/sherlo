/** Types for packSealedCore.js. Not published: neither is the script. */
import type { ReadStoredFile } from './storedCore';

export const LAID_PATHS: ReadonlyArray<{ stored: string; inSdk: string }>;

export function packSealedCore(options?: {
  sdkRoot?: string;
  readStoredFile?: ReadStoredFile;
}): Promise<void>;
