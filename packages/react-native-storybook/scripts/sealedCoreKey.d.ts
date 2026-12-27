/** Types for sealedCoreKey.js. Not published: neither is the script. */
export interface Loader {
  file: string;
  derFormat: string;
}

export interface Loaders {
  ios: Loader;
  android: Loader;
}

export const LOADERS: Loaders;
export const TEST_KEY_NAME: string;

export function refuseTestPublicKey(loaders?: Loaders): void;
export function stampPublicKey(publicKeyText: string, loaders?: Loaders): void;
export function withPublicKeyStamped<Result>(
  publicKeyText: string,
  run: () => Result | Promise<Result>,
  loaders?: Loaders,
): Promise<Result>;
export function healStampedLoaders(loaders?: Loaders): string[];
export function stampForRelease(
  env?: Record<string, string | undefined>,
  loaders?: Loaders,
): boolean;
