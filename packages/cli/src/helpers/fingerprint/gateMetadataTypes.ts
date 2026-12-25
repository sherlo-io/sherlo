/** The canonical per-platform `GateMetadataInput`, which matches the server's contract field for field. */
import type { GateDerivation } from '@sherlo/api-types';

/** Runtime JS engine class, derived from PROJECT CONFIG per platform. */
export type EngineClass = 'hermes' | 'jsc';

/** Bundle format detected from the embedded bundle bytes. */
export type BundleFormat = 'hbc' | 'plain-js' | 'ram';

/**
 * How a probe's gate metadata was derived (SHERLO-1761). Re-exported from the
 * wire contract so the CLI and the gate name the derivations identically:
 *   - 'binary' - read out of a compiled APK/IPA (`sherlo test --android/--ios` registration).
 *   - 'source' - estimated from the source tree + JS bundle (the staged road).
 *   - 'none'   - a no-build probe carrying no identity metadata (the staged road's pre-bundle probe).
 */
export type { GateDerivation };

export type GateMetadataInput = {
  /**
   * How this metadata was derived. REQUIRED so every construction site must
   * state its provenance - the compiler then guarantees no path silently omits
   * or fabricates. The gate excludes source/none-marked dimensions from the
   * binary-identity diff, so only 'binary' metadata is compared field-for-field
   * against the stored (always binary-derived) base.
   */
  derivedFrom: GateDerivation;
  /** Runtime engine of the shell - derived from project config, NOT bundle sniff. */
  engineClass?: EngineClass;
  /** Bundle format sniffed from the embedded bundle header. */
  bundleFormat?: BundleFormat;
  /** Whether an embedded JS bundle exists at the platform-default path (binary-only fact). */
  hasEmbeddedBundle?: boolean;
  /** Sorted list of asset paths/names recorded in the binary or produced by Metro. */
  assetInventory?: string[];
  /** Whether expo-updates is detected as enabled on this platform. */
  expoUpdatesEnabled?: boolean;
  /** Sherlo SDK protocol version BAKED into the binary - a binary-identity dimension. */
  sdkProtocolVersion?: string;
  /**
   * SDK protocol version the JS bundle REQUIRES (SHERLO-1761 compat input, NOT
   * an identity dimension). Source-derivable, checked by the gate's compat rule
   * against the base APK's baked `sdkProtocolVersion`; never folded into the
   * identity diff. Absent -> the compat rule does not apply.
   */
  requiredSdkProtocolVersion?: string;
  /** RN / Expo SDK versions, build mode - best-effort. */
  buildMetadata?: BuildMetadata;
};

export type BuildMetadata = {
  reactNativeVersion?: string;
  expoSdkVersion?: string;
  buildMode: 'debug' | 'release';
};
