/** Types for storedCore.js. Not published: neither is the script. */
export type ReadStoredFile = (objectKey: string) => Promise<Buffer | null>;

export function storageReaderWith(
  packageToken: string,
  options?: {
    fetchFromNetwork?: (url: string) => Promise<Response>;
    pauseBetweenTriesMs?: number;
  },
): ReadStoredFile;

export function describeFailure(error: unknown): string;
