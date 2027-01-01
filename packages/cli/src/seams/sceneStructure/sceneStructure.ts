/** What in `.sherlo/scenes` does not follow the one structure every project has. */
import type { SourceFile } from '../sourceFile';
import { checkAddresses } from './addresses';
import { checkCode, checkImports, checkMockFunctions } from './moduleRules';
import { readModules } from './modules';
import {
  noPersonNotes,
  notIdleNotes,
  outsideNotes,
  sameRequestNotes,
  sameSceneNotes,
  tsconfigNotes,
  unusedExportNotes,
} from './notes';
import { placeOf } from './places';
import { checkScenesFile } from './scenesFileRules';
import { scenesOfFile } from './scenesOfFile';
import type { StructureFindings, StructureProblem } from './types';

const HOLDS_MOCK_FUNCTIONS = ['api', 'data', 'app', 'screen'];

export function sceneStructure({
  files,
  outsideScenesFiles = [],
  tsconfig,
}: {
  /** Every code file of `.sherlo/scenes`. */
  files: SourceFile[];
  /** The paths of the scenes files anywhere else in the project. */
  outsideScenesFiles?: string[];
  tsconfig?: string;
}): StructureFindings {
  const notes = outsideNotes(outsideScenesFiles);
  if (files.length === 0) return { problems: [], notes };

  const { modules, unreadable } = readModules(files, tsconfig);
  const problems: StructureProblem[] = unreadable.map((file) => ({
    file,
    line: 1,
    what: 'The file cannot be read as code.',
    fix: 'Fix its syntax.',
  }));

  const placed = [...modules.values()].map((module) => ({ module, place: placeOf(module.path) }));
  const hasAppMocks = placed.some(({ place }) => place.kind === 'app');

  // A command's scenes, and the ones that open their own html, have no app: their files keep the
  // places and the helpers they have.
  const scenesFiles = placed
    .filter(({ place }) => place.kind === 'scenes')
    .map(({ module }) => ({ module, found: scenesOfFile(module, modules) }));
  const keepsItsPlace = new Set(
    scenesFiles
      .filter(
        ({ found: { scenes, notWrittenOut } }) =>
          scenes.length > 0 &&
          notWrittenOut.length === 0 &&
          scenes.every(({ shows }) => shows !== 'app')
      )
      .flatMap(({ module }) => [module.path, ...module.sources.map(({ file }) => file)])
  );

  for (const { module, place } of placed) {
    const report = (line: number, what: string, fix: string) =>
      problems.push({ file: module.path, line, what, fix });
    const mayStay =
      keepsItsPlace.has(module.path) && (place.kind === 'scenes' || place.kind === 'other');
    if (place.misplaced && !mayStay) report(1, place.misplaced.what, place.misplaced.fix);
    if (place.kind === 'test') continue;

    checkImports(module, place, report);
    checkCode(module, modules, report);
    checkAddresses(module, place.kind, modules, report);
    if (HOLDS_MOCK_FUNCTIONS.includes(place.kind)) checkMockFunctions(module, modules, report);
    const scenesFile = scenesFiles.find((each) => each.module === module);
    if (scenesFile) checkScenesFile(module, scenesFile.found, { modules, hasAppMocks }, report);
  }

  return {
    problems: problems.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
    notes: [
      ...scenesFiles.flatMap(({ module, found }) => [
        ...sameSceneNotes(module, found),
        ...noPersonNotes(module, found),
        ...notIdleNotes(module, found, modules),
      ]),
      ...sameRequestNotes(modules),
      ...(unreadable.length === 0 ? unusedExportNotes(modules) : []),
      ...notes,
      ...tsconfigNotes(tsconfig),
    ],
  };
}
