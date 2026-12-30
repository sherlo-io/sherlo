/**
 * THE GUIDE SHIPPED WITH THE CLI for the person's coding agent: `skill/SKILL.md` of the package,
 * listed in the package's `files`. The bundle reads it from `dist/../skill`, and the CLI run from
 * source from `src/seams/../../skill`.
 *
 * The file holds every version of the guide. A block opens with a marker naming the readers that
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
 * The line that sends the coding agent to the guide; it names the kinds of test that reader's guide
 * writes. `appFolder`: the app's folder from the repository's root, '' when the app is the root; the
 * guide's `npx sherlo` commands run there, so a monorepo's line names it.
 */
export function pointerFor(reader: GuideReader, appFolder: string): string {
  const tests = {
    stories: 'Sherlo stories',
    scenes: 'Sherlo stories or scenes',
    web: 'Sherlo scenes',
  }[reader];
  const where = appFolder === '' ? '' : `, and run its commands in ${toPosixPath(appFolder)}`;
  return `For finding untested screens or writing ${tests}, use the sherlo-tests skill first${where}.`;
}

/** The shipped guide for one reader. */
export function shippedSkillText(reader: GuideReader): string {
  const besideBundle = path.join(__dirname, '..', 'skill', 'SKILL.md');
  const fromSource = path.join(__dirname, '..', '..', 'skill', 'SKILL.md');
  const source = fs.readFileSync(fs.existsSync(besideBundle) ? besideBundle : fromSource, 'utf8');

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
