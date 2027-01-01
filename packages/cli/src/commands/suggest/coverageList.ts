/** The project's own list of looks, `.sherlo/scenes/coverage.md`, checked against its scenes - pure. */
import { SCENES_FOLDER } from '../../seams/sceneStructure/places';
import { sceneIdOf } from '../../../../scenes/src/ids';
import type { WrittenScene } from './writtenScenes';

export const COVERAGE_LIST = `${SCENES_FOLDER}coverage.md`;

export type CoverageRow = {
  line: number;
  text: string;
  ids: string[];
  /** The last cell holds ids and nothing else, so each of them must be a scene. */
  isOnlyIds: boolean;
  isAnswered: boolean;
};

const SCENE_ID = /[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*/g;
const ONLY_IDS = new RegExp(`^${SCENE_ID.source}(\\s*,\\s*${SCENE_ID.source})*$`);

/** The rows of every table in the list; the last cell of each says its scene, or why it has none. */
export function coverageRows(markdown: string): CoverageRow[] {
  const lines = markdown.split(/\r?\n/);
  const isRule = (line = '') => /^\s*\|?[\s:|-]*-[\s:|-]*$/.test(line) && line.includes('|');
  let isInTable = false;
  return lines.flatMap((line, at) => {
    if (isRule(line)) {
      isInTable = true;
      return [];
    }
    if (!line.trim().startsWith('|')) isInTable = false;
    if (!isInTable) return [];
    const cells = line
      .trim()
      .replace(/^\||(?<!\\)\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((cell) => cell.replace(/`/g, '').trim());
    const last = cells[cells.length - 1];
    return [
      {
        line: at + 1,
        text: cells.slice(0, -1).filter(Boolean).join(' - '),
        ids: last.match(SCENE_ID) ?? [],
        isOnlyIds: ONLY_IDS.test(last),
        isAnswered: last !== '',
      },
    ];
  });
}

/** What the list and the scenes disagree on, one sentence each, with the line. */
export function coverageProblems(
  rows: CoverageRow[],
  { scenes, notWrittenOut }: { scenes: WrittenScene[]; notWrittenOut: string[] }
): { line?: number; what: string }[] {
  const existing = new Set(scenes.map(({ id }) => id));
  const listed = new Set(rows.flatMap(({ ids }) => ids));
  // The scenes of such a file cannot all be known, so none of its ids is called missing.
  const unknown = notWrittenOut.map((file) => sceneIdOf(file, ''));
  return [
    ...rows.flatMap(({ line, text, ids, isOnlyIds, isAnswered }) => [
      ...(isOnlyIds ? ids : [])
        .filter((id) => !existing.has(id) && !unknown.some((start) => id.startsWith(start)))
        .map((id) => ({ line, what: `there is no scene ${id}` })),
      ...(isAnswered ? [] : [{ line, what: `the last column is empty: ${text}` }]),
    ]),
    ...scenes
      .filter(({ id }) => !listed.has(id))
      .map(({ id, file }) => ({ what: `${id} is not in the list (${file})` })),
  ];
}
