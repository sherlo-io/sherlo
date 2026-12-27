/** What a bundle's sidecar records about the base fingerprint of the machine that emitted it. */
export type RecordedBaseFingerprint = {
  hash: string;
  /** The version-suppressed `@expo/fingerprint` hash the base was built on. */
  nativeFingerprint: string;
  /** The checkout files the fingerprint depends on, and their digest at emit. */
  nativeInputs: {
    /** Project-relative paths, sorted; a directory stands for its whole tree. */
    paths: string[];
    digest: string;
  };
};
