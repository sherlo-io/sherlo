/**
 * THE SCENES FOLDER CHECK - `sherlo capture` and `sherlo test` read `.sherlo/scenes` before
 * anything else, and refuse with every problem at once. The rules are in ./sceneStructure; only
 * this file reads the disk.
 */
import fg from 'fast-glob';
import fs from 'fs';
import path from 'path';
import { SCENE_FILE_ENDINGS } from '../../../../scenes/src/ids';
import { throwError } from '../../helpers';
import { NOT_THE_APP } from '../coverageScan';
import logInfo from '../logInfo';
import { SCENES_FOLDER } from './places';
import { sceneStructure } from './sceneStructure';
import type { StructureFindings, StructureProblem } from './types';

/** Refuses the scenes of the project in `root` that do not follow the structure. */
export function checkSceneStructure(root: string, { printNotes }: { printNotes: boolean }): void {
  const { problems, notes } = readSceneStructure(root);
  if (printNotes) for (const note of notes) logInfo({ message: note });
  if (problems.length > 0) throwError({ message: problemsText(problems) });
}

export function readSceneStructure(root: string): StructureFindings {
  const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
  const inScenes = fg.sync(`${SCENES_FOLDER}**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}`, {
    cwd: root,
    dot: true,
    ignore: ['**/node_modules/**', '**/*.d.{ts,mts,cts}'],
  });
  // A project with no scenes is not searched, nor told of them: a file may only happen to have the
  // name.
  const outside =
    inScenes.length === 0
      ? []
      : fg.sync(
          SCENE_FILE_ENDINGS.map((ending) => `**/*${ending}`),
          { cwd: root, ignore: NOT_THE_APP, suppressErrors: true }
        );
  return sceneStructure({
    files: inScenes.sort().map((file) => ({ path: file, text: read(file) })),
    outsideScenesFiles: outside.sort(),
    tsconfig: fs.existsSync(path.join(root, 'tsconfig.json')) ? read('tsconfig.json') : undefined,
  });
}

const problemsText = (problems: StructureProblem[]): string =>
  [
    `.sherlo/scenes has ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} to fix first.`,
    ...problems.map(({ file, line, what, fix }) => `${file}:${line}\n  ${what}\n  Fix: ${fix}`),
  ].join('\n\n');
