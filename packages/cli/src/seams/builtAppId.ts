/**
 * THE APP'S ID AS THE BUILT APP CARRIES IT - for an app whose project names none: Expo's default
 * template names no bundle identifier and no package, and `expo prebuild` gives the app a default
 * one only inside the native folder it makes and the build then removes.
 *
 *   iOS      `CFBundleIdentifier` of the app's Info.plist, binary (as Xcode writes it) or XML, from
 *            an `.app` folder or an app packed as `.tar` or `.tar.gz`
 *   Android  the `package` of the APK's AndroidManifest.xml, which is Android binary XML
 *
 * Read with Node and the `tar` and `unzip` the CLI already reads app builds with; never with
 * plutil or aapt, which a machine may not have. An app it cannot read gives no id and throws nothing.
 */
import fs from 'fs';
import path from 'path';
import type { Platform } from '@sherlo/api-types';
import {
  AXML_CHUNK_START_TAG,
  AXML_CHUNK_STRING_POOL,
  parseAxmlStringPool,
} from '../helpers/fingerprint/gateMetadata';
import { readBytesInArchive } from '../helpers/getValidatedBinariesInfoAndNextBuildIndex/getBinariesInfoAndNextBuildIndex/getLocalBinariesInfo/accessFileInArchive';
import { IOS_TAR_BUNDLE_PREFIX } from '../helpers/readBuiltAppSherloJson';
import { shellSafeAppId } from './deviceStateAppId';

/** The app's id inside the built app at `appPath`, or undefined when it names none. */
export async function builtAppIdOf(
  platform: Platform,
  appPath: string,
  projectRoot: string
): Promise<string | undefined> {
  if (platform === 'android') {
    const manifest = appPath.endsWith('.apk')
      ? await readBytesInArchive({
          archive: appPath,
          file: 'AndroidManifest.xml',
          type: 'unzip',
          projectRoot,
        })
      : undefined;
    const id = manifest && packageInManifest(manifest);
    return id ? shellSafeAppId(id) : undefined;
  }

  const appFolderPlist = path.join(appPath, 'Info.plist');
  const infoPlist = appPath.endsWith('.app')
    ? fs.existsSync(appFolderPlist)
      ? fs.readFileSync(appFolderPlist)
      : undefined
    : await readBytesInArchive({
        archive: appPath,
        file: `${IOS_TAR_BUNDLE_PREFIX}Info.plist`,
        type: 'tar',
        projectRoot,
      });
  const id = infoPlist && bundleIdentifierInPlist(infoPlist);
  return id ? shellSafeAppId(id) : undefined;
}

/**
 * `CFBundleIdentifier` of an Info.plist, binary or XML. An archive's pattern may match an app
 * nested inside the app (a watch app), whose plist then follows the app's own; a nested app's id
 * always starts with its host's, so the shortest id is the app's.
 */
export function bundleIdentifierInPlist(plist: Buffer): string | undefined {
  const isBinary =
    plist.subarray(0, BINARY_PLIST_MAGIC.length).toString('latin1') === BINARY_PLIST_MAGIC;
  const ids = isBinary
    ? splitAt(plist, BINARY_PLIST_MAGIC).map(bundleIdentifierInBinaryPlist)
    : [...plist.toString('utf8').matchAll(XML_BUNDLE_IDENTIFIER)].map((match) => match[1].trim());
  return ids.filter((id): id is string => Boolean(id)).sort((a, b) => a.length - b.length)[0];
}

const BINARY_PLIST_MAGIC = 'bplist00';
const XML_BUNDLE_IDENTIFIER = /<key>CFBundleIdentifier<\/key>\s*<string>([^<]*)<\/string>/g;

/** Each binary plist of several written one after another. */
function splitAt(buffer: Buffer, magic: string): Buffer[] {
  const parts: Buffer[] = [];
  let start = 0;
  while (start < buffer.length) {
    const next = buffer.indexOf(magic, start + magic.length, 'latin1');
    const end = next === -1 ? buffer.length : next;
    parts.push(buffer.subarray(start, end));
    start = end;
  }
  return parts;
}

/**
 * The top dictionary's `CFBundleIdentifier` of one binary plist (Apple's `bplist00`): a 32-byte
 * trailer at the end names the offset table and the top object, and the dictionary holds the
 * references of its keys, then of its values.
 */
function bundleIdentifierInBinaryPlist(plist: Buffer): string | undefined {
  try {
    const trailer = plist.subarray(plist.length - 32);
    const offsetSize = trailer.readUInt8(6);
    const referenceSize = trailer.readUInt8(7);
    const topObject = Number(trailer.readBigUInt64BE(16));
    const offsetTable = Number(trailer.readBigUInt64BE(24));
    const readUnsigned = (at: number, size: number): number =>
      plist.subarray(at, at + size).reduce((value, byte) => value * 256 + byte, 0);
    const offsetOf = (reference: number): number =>
      readUnsigned(offsetTable + reference * offsetSize, offsetSize);

    /** An object's kind (the high half of its marker byte), its length and where its data starts. */
    const headerAt = (at: number): { kind: number; length: number; start: number } => {
      const marker = plist.readUInt8(at);
      const kind = marker >> 4;
      // A length of 15 and up is written after the marker, as an integer object of its own.
      if ((marker & 0x0f) !== 0x0f) return { kind, length: marker & 0x0f, start: at + 1 };
      const lengthSize = 1 << (plist.readUInt8(at + 1) & 0x0f);
      return { kind, length: readUnsigned(at + 2, lengthSize), start: at + 2 + lengthSize };
    };
    const stringAt = (reference: number): string | undefined => {
      const { kind, length, start } = headerAt(offsetOf(reference));
      if (kind === 0x5) return plist.toString('latin1', start, start + length);
      // A UTF-16 string is big-endian; Node reads only little-endian.
      const utf16 = Buffer.from(plist.subarray(start, start + length * 2));
      return kind === 0x6 ? utf16.swap16().toString('utf16le') : undefined;
    };

    const dictionary = headerAt(offsetOf(topObject));
    if (dictionary.kind !== 0xd) return undefined;
    for (let index = 0; index < dictionary.length; index++) {
      const key = readUnsigned(dictionary.start + index * referenceSize, referenceSize);
      if (stringAt(key) !== 'CFBundleIdentifier') continue;
      const valueAt = dictionary.start + (dictionary.length + index) * referenceSize;
      return stringAt(readUnsigned(valueAt, referenceSize));
    }
    return undefined;
  } catch {
    // A plist cut short or not a plist at all: it names no id.
    return undefined;
  }
}

/**
 * The `package` attribute of the `<manifest>` tag of an Android binary manifest. The attribute has
 * no namespace, and its raw value is the index of its text in the string pool.
 */
export function packageInManifest(manifest: Buffer): string | undefined {
  try {
    const headerSize = manifest.readUInt16LE(2);
    let strings: string[] | undefined;
    for (let offset = headerSize; offset + 8 <= manifest.length;) {
      const chunkType = manifest.readUInt16LE(offset);
      const chunkSize = manifest.readUInt32LE(offset + 4);
      if (chunkSize < 8) return undefined;

      if (chunkType === AXML_CHUNK_STRING_POOL) {
        strings = parseAxmlStringPool(manifest, offset)?.strings;
      } else if (chunkType === AXML_CHUNK_START_TAG && strings) {
        if (strings[manifest.readUInt32LE(offset + 20)] !== 'manifest') return undefined;
        const attributeCount = manifest.readUInt32LE(offset + 28) & 0xffff;
        for (let index = 0; index < attributeCount; index++) {
          const attribute = offset + 36 + index * 20;
          if (strings[manifest.readUInt32LE(attribute + 4)] !== 'package') continue;
          return strings[manifest.readUInt32LE(attribute + 8)];
        }
        return undefined;
      }
      offset += chunkSize;
    }
    return undefined;
  } catch {
    // A manifest cut short or not binary XML: it names no id.
    return undefined;
  }
}
