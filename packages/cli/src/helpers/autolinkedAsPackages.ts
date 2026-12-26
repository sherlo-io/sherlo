import type { PackageVersions } from './lockfilePackages';

/** `name@version` entries are packages with exactly one version each. */
export default function autolinkedAsPackages(entries: string[]): PackageVersions[] {
  return entries.map((entry) => {
    // A scoped name holds its own `@`, so the version starts at the LAST one.
    const separator = entry.lastIndexOf('@');
    if (separator <= 0) return { name: entry, versions: [] };
    return { name: entry.slice(0, separator), versions: [entry.slice(separator + 1)] };
  });
}
