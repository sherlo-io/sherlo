/**
 * A folder packed as a zip archive, the shape of an APK, by Node alone: a test needs no `zip`
 * program on the machine. Entries are stored as they are.
 */
import fs from "fs";
import path from "path";
import { gzipSync } from "zlib";

/** 1 January 1980, the earliest date a zip entry can carry. */
const DOS_DATE = 0x0021;
/** The entry names are UTF-8. */
const UTF8_NAMES = 0x0800;

type ZipShape = {
  /** The files under this path go in first, so a case can pick the order the archive lists. */
  first?: string;
  /** Also list each folder as an entry of its own, as `zip -r` does and an APK build does not. */
  folderEntries?: boolean;
};

/** Writes every file of `folder` into `archive`. */
export function zipFolder(
  archive: string,
  folder: string,
  { first, folderEntries = false }: ZipShape = {},
): void {
  const names = namesIn(folder, folderEntries).sort();
  const leads = (name: string) => first !== undefined && name.startsWith(`${first}/`);
  const ordered = [...names.filter(leads), ...names.filter((name) => !leads(name))];

  const entries: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const name of ordered) {
    const data = name.endsWith("/") ? Buffer.alloc(0) : fs.readFileSync(path.join(folder, name));
    const nameBytes = Buffer.from(name, "utf8");
    const facts = factsOf(data, nameBytes);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    facts.copy(local, 4);
    entries.push(local, nameBytes, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    facts.copy(central, 6);
    central.writeUInt32LE(offset, 42);
    directory.push(central, nameBytes);

    offset += local.length + nameBytes.length + data.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(ordered.length, 8);
  end.writeUInt16LE(ordered.length, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  fs.writeFileSync(archive, Buffer.concat([...entries, ...directory, end]));
}

/** What an entry's local header and its directory record both say, in the same order. */
function factsOf(data: Buffer, name: Buffer): Buffer {
  const packed = gzipSync(data);
  const checksum = packed.readUInt32LE(packed.length - 8);

  const facts = Buffer.alloc(26);
  facts.writeUInt16LE(20, 0);
  facts.writeUInt16LE(UTF8_NAMES, 2);
  facts.writeUInt16LE(DOS_DATE, 8);
  facts.writeUInt32LE(checksum, 10);
  facts.writeUInt32LE(data.length, 14);
  facts.writeUInt32LE(data.length, 18);
  facts.writeUInt16LE(name.length, 22);
  return facts;
}

/**
 * What lies under a folder, as paths relative to it with forward slashes; with `folderEntries`,
 * each folder too, ending in a slash.
 */
function namesIn(folder: string, folderEntries: boolean, under = ""): string[] {
  return fs.readdirSync(path.join(folder, under), { withFileTypes: true }).flatMap((entry) => {
    const name = under ? `${under}/${entry.name}` : entry.name;
    if (!entry.isDirectory()) return [name];
    const inside = namesIn(folder, folderEntries, name);
    return folderEntries ? [`${name}/`, ...inside] : inside;
  });
}
