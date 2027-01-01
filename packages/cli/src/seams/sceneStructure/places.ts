/** Where each file of `.sherlo/scenes` belongs, told from its path alone. */
import {
  isNamedForFolders,
  SCENE_FILE_ENDINGS,
  sceneIdOf,
  scenePathOf,
  screenOfFile,
} from '../../../../scenes/src/ids';
import { isPascalCase } from '../../../../scenes/src/refusals';

export const SCENES_FOLDER = '.sherlo/scenes/';

export type PlaceKind = 'api' | 'data' | 'app' | 'steps' | 'screen' | 'scenes' | 'test' | 'other';

export type Place = {
  kind: PlaceKind;
  /** The folders under `.sherlo/scenes` the file sits in, as `Project/Build`. */
  folder?: string;
  /** Set when the file is not where the structure has it. */
  misplaced?: {
    what: string;
    /** Where the file goes, under `.sherlo/scenes`, when its path alone tells. */
    to?: string;
    /** `taken` is the file that has the place `to` already, or that another file moves to. */
    fix: (taken?: string) => string;
  };
};

/** A file may import only from a kind of a lower order, and data from data. */
export const IMPORT_ORDER: Record<Exclude<PlaceKind, 'test' | 'other'>, number> = {
  api: 0,
  data: 1,
  app: 2,
  steps: 3,
  screen: 4,
  scenes: 5,
};

export function placeOf(file: string): Place {
  const parts = file.slice(SCENES_FOLDER.length).split('/');
  const base = parts[parts.length - 1];
  const folders = parts.slice(0, -1);
  const folder = folders.length > 0 ? folders.join('/') : undefined;
  const [, stem, extension] = /^(.*?)\.([^.]+)$/.exec(base) ?? [undefined, base, 'ts'];

  if (/\.(test|spec)\.[^.]+$/.test(base)) return { kind: 'test', folder };

  if (SCENE_FILE_ENDINGS.some((ending) => base.endsWith(ending))) {
    const screen = screenOfFile(base);
    if (isScreenPlace(screen, folders)) return { kind: 'scenes', folder, ...repeat(folders, base) };
    const what =
      'A scenes file is named for its folder, or for the last few of its folders joined, ' +
      'and every name is PascalCase.';
    const name = pascalCase(screen);
    // No screen sits in the data folder, so a move leads out of it.
    const own = withoutRepeats(
      (folders[0] === 'data' ? folders.slice(1) : folders).map(pascalCase)
    );
    // A file with a name of its own is a part of the folder it sits in.
    const wanted = withoutRepeats(
      [own, own.slice(0, -1)].find((each) => isNamedForFolders(name, each)) ?? [...own, name]
    );
    if (![...wanted, name].every(isPascalCase)) {
      const newIds = isPascalCase(name)
        ? ''
        : ' This changes its scene ids, so their pictures must be approved again.';
      const fix = `${renameTo(`scenes.${extension}`)}.${newIds}`;
      return { kind: 'scenes', folder, misplaced: { what, fix: () => fix } };
    }
    const to = `${[...wanted, name].join('/')}.scenes.${extension}`;
    return {
      kind: 'scenes',
      folder,
      misplaced: {
        what,
        to,
        fix: (taken) => `${moveTo(to, taken)}.${changedIds(base, taken ?? to)}`,
      },
    };
  }

  if (stem === 'index') {
    return {
      kind: 'other',
      folder,
      misplaced: {
        what: 'An index file hides which file a name comes from.',
        fix: () => 'Delete it, and import each name from the file that holds it.',
      },
    };
  }

  const mocksOf = /^(.+)\.mocks$/.exec(stem)?.[1];
  if (folder === undefined) {
    if (stem === 'app.mocks') return { kind: 'app' };
    if (stem === 'app.steps') return { kind: 'steps' };
  } else if (folders[0] === 'data') {
    const isDeep = folders.length > 1;
    if (stem === 'api' && !isDeep) return { kind: 'api', folder };
    const fits = mocksOf !== undefined && !isDeep;
    const to = `data/${stem === 'api' ? stem : `${mocksOf ?? stem}.mocks`}.${extension}`;
    return {
      kind: 'data',
      folder,
      ...(!fits && {
        misplaced: {
          what: 'The data folder holds api.ts and one <thing>.mocks.ts for each kind of data.',
          to,
          fix: (taken) => `${moveTo(to, taken)}.`,
        },
      }),
    };
  } else if (mocksOf !== undefined && isScreenPlace(mocksOf, folders)) {
    return { kind: 'screen', folder, ...repeat(folders, base) };
  }

  if (mocksOf !== undefined) {
    const own = pascalCase(mocksOf);
    const wanted = withoutRepeats(folder === undefined ? [own] : folders.map(pascalCase));
    const name = isNamedForFolders(own, wanted) ? own : wanted[wanted.length - 1];
    const to = [...wanted, name].every(isPascalCase)
      ? `${[...wanted, name].join('/')}.mocks.${extension}`
      : undefined;
    const ofScreen = (taken?: string): string => {
      if (to !== undefined && taken === undefined) return `, or to ${to} when it fills one screen.`;
      const change = to === undefined ? renameTo(`mocks.${extension}`) : moveTo(to, taken);
      return `. When it fills one screen: ${change}.`;
    };
    return {
      kind: 'screen',
      folder,
      misplaced: {
        what: 'This mocks file is in no place of the structure.',
        to,
        fix: (taken) =>
          `Move it to data/<thing>.mocks.${extension} when it holds data${ofScreen(taken)}`,
      },
    };
  }
  return {
    kind: 'other',
    folder,
    misplaced: {
      what: 'This file is in no place of the structure.',
      fix: () =>
        'Move its mocks and data to data/<thing>.mocks.ts and its shared taps to app.steps.ts, then delete it.',
    },
  };
}

const moveTo = (to: string, taken?: string): string =>
  taken === undefined
    ? `Move it to ${to}`
    : `Add what it holds to ${taken}, which another file has or moves to, then delete this file`;

/** For a name no PascalCase one can be made of, as `2fa`. */
const renameTo = (ending: string): string =>
  'Give the file and each of its folders a PascalCase name that starts with a letter, ' +
  `as TwoFactor/TwoFactor.${ending}`;

/** Whether the files of the screen, or of the part of one, called `name` belong in these folders. */
const isScreenPlace = (name: string, folders: string[]): boolean =>
  [...folders, name].every(isPascalCase) && isNamedForFolders(name, folders);

/**
 * The folders with no name repeated from the one above: `Build/BuildComments` is `Build/Comments`.
 * They are the names a person sees, so this reads them from the rule that shows them.
 */
function withoutRepeats(folders: string[]): string[] {
  const named = `${SCENES_FOLDER}${folders.join('/')}/${folders[folders.length - 1]}.scenes.ts`;
  const shown = scenePathOf(named);
  // `Build/Build2` is shown as `2`, which no folder may be called.
  return folders.map((each, depth) => (isPascalCase(shown[depth]) ? shown[depth] : each));
}

/**
 * Refuses a part's folder that repeats its screen's name. The `include` and `exclude` patterns of
 * sherlo.config.json then match the name a person sees and the path of the file alike. The file
 * itself may repeat it: its name is the scene's id, which holds no folder.
 */
function repeat(folders: string[], base: string): Pick<Place, 'misplaced'> {
  const wanted = withoutRepeats(folders).join('/');
  if (wanted === folders.join('/')) return {};
  const to = `${wanted}/${base}`;
  return {
    misplaced: {
      what: "A part's folder does not repeat the name of the folder it is in.",
      to,
      fix: (taken) => `${moveTo(to, taken)}.`,
    },
  };
}

/**
 * What a new file name costs: approved pictures follow the id, and `chat-room` and `ChatRoom` give
 * two. Empty when the ids stay, as from `inbox` to `Inbox`.
 */
function changedIds(from: string, to: string): string {
  const [before, after] = [from, to].map((file) => sceneIdOf(file, ''));
  return before === after
    ? ''
    : ` This changes its scene ids from ${before} to ${after}, so their pictures must be approved again.`;
}

/** `chat-room` is `ChatRoom`, `inbox` is `Inbox`. */
function pascalCase(name: string): string {
  return name
    .split(/[^A-Za-z0-9]+/)
    .map((word) => word.slice(0, 1).toUpperCase() + word.slice(1))
    .join('');
}
