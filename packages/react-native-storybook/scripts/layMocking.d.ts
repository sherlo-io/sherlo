/** Types for layMocking.js. Not published: neither is the script. */
export const LAID_MOCKING: { inPackage: string; inSdk: string; leftOut?: string[] }[];

export const MUST_HOLD: string[];

export function layMocking(options?: { sdkRoot?: string; packageRoot?: string }): void;
