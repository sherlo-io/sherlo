/**
 * WHICH iOS VERSION A RELEASE OF ASYNC-STORAGE NEEDS, read the way a build reads it: from the
 * podspec in the release's own tarball on the npm registry. It checks the release an Expo SDK
 * picks: setup adds that async-storage only when the release declares iOS 15 or higher, as the iOS
 * versions Sherlo's simulators run need. A bare app gets its pinned version with no registry read.
 */
import { gunzipSync } from "zlib";
import fetch from "node-fetch";
import { SETUP_REQUEST_TIMEOUT_MS } from "../constants";

const REGISTRY_URL = "https://registry.npmjs.org/@react-native-async-storage%2Fasync-storage";
const TAR_BLOCK = 512;

export type AsyncStorageRelease = { version: string; iosMinimum: string };

/** The content of the first file in a tar archive whose path ends the way `suffix` says. */
export function fileEndingWith(tar: Buffer, suffix: string): string | null {
  let offset = 0;
  while (offset + TAR_BLOCK <= tar.length) {
    const name = tar.toString("utf8", offset, offset + 100).replace(/\0.*$/s, "");
    // The empty blocks that end an archive have no size to read: it is NaN, and ends the loop.
    const size = parseInt(tar.toString("utf8", offset + 124, offset + 136).trim(), 8);
    const start = offset + TAR_BLOCK;
    if (name.endsWith(suffix)) return tar.toString("utf8", start, start + size);
    const sizeInBlocks = size / TAR_BLOCK;
    offset = start + Math.ceil(sizeInBlocks) * TAR_BLOCK;
  }
  return null;
}

/** The iOS version a podspec names (`s.platforms = { :ios => "15.0" }`), null when it names none. */
export function iosMinimumOfPodspec(podspec: string): string | null {
  return /:ios\s*=>\s*["'](\d+(?:\.\d+)*)["']/.exec(podspec)?.[1] ?? null;
}

/**
 * The release asked for (the one version an Expo SDK picks) and the iOS version its podspec
 * declares. Null when the registry or the podspec cannot be read: setup then adds nothing it
 * cannot vouch for.
 */
export async function readAsyncStorageRelease(
  version: string,
): Promise<AsyncStorageRelease | null> {
  try {
    const release = (await (
      await fetch(`${REGISTRY_URL}/${version}`, { timeout: SETUP_REQUEST_TIMEOUT_MS })
    ).json()) as {
      version?: string;
      dist?: { tarball?: string };
    };
    if (!release.version || !release.dist?.tarball) return null;

    const tarballAnswer = await fetch(release.dist.tarball, { timeout: SETUP_REQUEST_TIMEOUT_MS });
    const tarball = Buffer.from(await tarballAnswer.arrayBuffer());
    const podspec = fileEndingWith(gunzipSync(tarball), ".podspec");
    const iosMinimum = podspec && iosMinimumOfPodspec(podspec);
    return iosMinimum ? { version: release.version, iosMinimum } : null;
  } catch {
    // No network, a registry that timed out, or an answer that is not a release: the same
    // unreadable answer.
    return null;
  }
}
