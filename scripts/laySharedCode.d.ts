/** Types for laySharedCode.js, for its test. */
export interface LaidPart {
  source: 'mocking' | 'scenes';
  from?: string;
  to: string;
  leftOut?: string[];
  added?: Record<string, string>;
  asCommonJs?: boolean;
}

export const LAID_CODE: Record<string, { parts: LaidPart[]; mustHold: string[] }>;

export function laySharedCode(
  packageName: string,
  options?: { packageRoot?: string; scenesRoot?: string; mockingRoot?: string }
): void;
