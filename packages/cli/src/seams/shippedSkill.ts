/**
 * THE GUIDE SHIPPED WITH THE CLI for the person's coding agent: `skill/SKILL.md` of the package and
 * the files it sends to, `skill/references/*.md`. The package's `files` lists the whole folder. The
 * bundle reads it from `dist/../skill`, and the CLI run from source from `src/seams/../../skill`.
 *
 * Each file holds every version of its text. A block opens with a marker naming the readers that
 * keep it, such as `<!-- scenes -->` or `<!-- scenes web -->`, and closes with the same names after
 * a slash; blocks are not nested, and a line outside them is for every reader. The version handed
 * out keeps one reader's lines and no marker line.
 */
import fs from 'fs';
import path from 'path';
import { toPosixPath } from '../helpers';

/**
 * Who the guide is for: a React Native team with scenes off (`stories`) or on (`scenes`), or a
 * project that takes the browser road (`web`).
 */
export type GuideReader = 'stories' | 'scenes' | 'web';

const BLOCK_MARKER = /^<!-- (\/?)((?:stories|scenes|web)(?: (?:stories|scenes|web))*) -->$/;

/**
 * The line that sends the coding agent to the guide; it names what that reader's guide teaches: the
 * kinds of test it writes and, for React Native alone, finding untested screens. `appFolder`: the
 * app's folder from the repository's root, '' when the app is the root; the guide's `npx sherlo`
 * commands run there, so a monorepo's line names it.
 */
export function pointerFor(reader: GuideReader, appFolder: string): string {
  const tasks = {
    stories: 'finding untested screens or writing Sherlo stories',
    scenes: 'finding untested screens or writing Sherlo stories or scenes',
    web: 'writing Sherlo scenes',
  }[reader];
  const where = appFolder === '' ? '' : `, and run its commands in ${toPosixPath(appFolder)}`;
  return `For ${tasks}, use the sherlo-tests skill first${where}.`;
}

/** The folder of the guide in the package. */
function shippedSkillFolder(): string {
  const besideBundle = path.join(__dirname, '..', 'skill');
  return fs.existsSync(besideBundle) ? besideBundle : path.join(__dirname, '..', '..', 'skill');
}

/** The shipped guide for one reader. */
export function shippedSkillText(reader: GuideReader, folder = shippedSkillFolder()): string {
  return textFor(reader, fs.readFileSync(path.join(folder, 'SKILL.md'), 'utf8'));
}

/**
 * The guide's second files for one reader, by file name: an agent opens one only when it needs it.
 * A file that holds nothing for this reader is left out.
 */
export function shippedReferences(
  reader: GuideReader,
  folder = shippedSkillFolder()
): Map<string, string> {
  const references = path.join(folder, 'references');
  if (!fs.existsSync(references)) return new Map();
  return new Map(
    fs
      .readdirSync(references)
      .filter((name) => name.endsWith('.md'))
      .sort()
      .map((name) => {
        const source = fs.readFileSync(path.join(references, name), 'utf8');
        return [name, textFor(reader, source)] as const;
      })
      .filter(([, text]) => text.trim() !== '')
  );
}

/** The lines of a shipped file that one reader keeps, with no marker line. */
function textFor(reader: GuideReader, source: string): string {
  const kept: string[] = [];
  let blockReaders: string[] | null = null;
  for (const line of source.split('\n')) {
    const marker = BLOCK_MARKER.exec(line.trim());
    if (marker) {
      blockReaders = marker[1] ? null : marker[2]!.split(' ');
      continue;
    }
    if (blockReaders && !blockReaders.includes(reader)) continue;
    kept.push(line);
  }
  return kept.join('\n');
}
