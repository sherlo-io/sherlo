/** What in `.sherlo/scenes` does not follow the one structure every project has. */
import type { SourceFile } from '../sourceFile';
import { checkAddresses } from './addresses';
import { checkCode, checkImports, checkMockFunctions } from './moduleRules';
import { filesBehind, type Modules, readModules } from './modules';
import {
  noPersonNotes,
  notIdleNotes,
  outsideNotes,
  sameRequestNotes,
  sameSceneNotes,
  tsconfigNotes,
  unusedExportNotes,
} from './notes';
import { placeOf, SCENES_FOLDER } from './places';
import { checkMockCalls, checkScenesFile } from './scenesFileRules';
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
  const keepsItsPlace = withTheirImports(
    scenesFiles
      .filter(
        ({ found: { scenes, notWrittenOut } }) =>
          scenes.length > 0 &&
          notWrittenOut.length === 0 &&
          scenes.every(({ shows }) => shows !== 'app')
      )
      .map(({ module }) => module.path),
    modules
  );

  // The file at each place, whatever its extension. A misplaced file joins once it is sent there,
  // so no two are sent to one path.
  const takenPlaces = new Map(
    files.map(({ path }) => path.slice(SCENES_FOLDER.length)).map((to) => [placeKey(to), to])
  );

  for (const { module, place } of placed) {
    const report = (line: number, what: string, fix: string) =>
      problems.push({ file: module.path, line, what, fix });
    const mayStay =
      keepsItsPlace.has(module.path) && (place.kind === 'scenes' || place.kind === 'other');
    if (place.misplaced && !mayStay) {
      const { what, to, fix } = place.misplaced;
      const taken = to === undefined ? undefined : takenPlaces.get(placeKey(to));
      report(1, what, fix(taken));
      if (to !== undefined && taken === undefined) takenPlaces.set(placeKey(to), to);
    }
    if (place.kind === 'test') continue;

    checkImports(module, place, report);
    checkCode(module, modules, report);
    checkAddresses(module, place.kind, modules, report);
    if (HOLDS_MOCK_FUNCTIONS.includes(place.kind)) checkMockFunctions(module, modules, report);
    if (place.kind === 'steps') checkMockCalls(module, 'app.steps.ts', report);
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

const placeKey = (to: string): string => to.replace(/\.[^.]+$/, '');

/** The files, with every file they import, and the ones those import. */
function withTheirImports(paths: string[], modules: Modules): Set<string> {
  const found = new Set(paths);
  // A set that grows while it is walked is walked to its new end.
  for (const path of found) {
    for (const source of modules.get(path)?.sources ?? []) {
      for (const file of filesBehind(source, modules)) found.add(file);
    }
  }
  return found;
}
