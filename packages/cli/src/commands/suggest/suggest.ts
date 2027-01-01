/**
 * `sherlo suggest` - what to test next, ranked from the app's code and git history alone.
 *
 * ZERO CONFIG, and no token. ./appFiles reads the app and the workspace packages it depends on; the
 * variants a story lacks come from `coverage --props`' reader (../../seams/storyPropValues) when the
 * app has TypeScript. See ./suggestItems for the ranking. `--facts <file>` prints what to know to
 * write the tests of one screen (./screenFacts).
 */
import fs from 'fs';
import path from 'path';
import { ALL_OPTION, FACTS_OPTION, JSON_OPTION } from '../../constants';
import { throwError } from '../../helpers';
import {
  getCwd,
  openAppTypes,
  type SourceFile,
  storyPropValues,
  takesBrowserRoad,
} from '../../seams';
import { scenesOn } from '../shared/sceneOptions';
import { isOfPackage, readSuggestFiles } from './appFiles';
import { COVERAGE_LIST, coverageProblems, coverageRows } from './coverageList';
import { emptyFields } from './emptyFields';
import { gitHistory } from './gitHistory';
import { factsFileOf, factsLines, screenFacts } from './screenFacts';
import { screenGraph } from './screenGraph';
import { suggestItems, topOfEachKind, type SuggestItem } from './suggestItems';
import { writtenScenes, type WrittenScenes } from './writtenScenes';

type SuggestOptions = {
  [ALL_OPTION]?: boolean;
  [FACTS_OPTION]?: string;
  [JSON_OPTION]?: boolean;
};

const TOP = 10;

async function missingVariants(root: string, files: SourceFile[]): Promise<Map<string, string>> {
  const variants = new Map<string, string>();
  try {
    const types = await openAppTypes(root);
    try {
      for (const component of storyPropValues({ files, types }).components) {
        for (const prop of component.props) {
          const value = prop.missing?.[0];
          if (value === undefined) continue;
          variants.set(component.file, value === 'true' ? prop.prop : `${prop.prop}=${value}`);
          break;
        }
      }
    } finally {
      types.close();
    }
  } catch {
    // No TypeScript in the app: no variant is suggested.
  }
  return variants;
}

/** What the project's own list of looks gets wrong; nothing when the project has no list. */
function listProblems(root: string, written: WrittenScenes) {
  const list = path.join(root, COVERAGE_LIST);
  if (!fs.existsSync(list)) return [];
  return coverageProblems(coverageRows(fs.readFileSync(list, 'utf8')), written);
}

/** The name column: an item the rules could not settle shows `?` after its name. */
const nameOf = (item: SuggestItem): string => (item.unsure ? `${item.name} ?` : item.name);

function line(rank: number, item: SuggestItem, widths: { name: number; file: number }): string {
  return (
    `${String(rank).padStart(2)} ${item.kind.padEnd(5)}  ${nameOf(item).padEnd(widths.name)}  ` +
    `${item.file.padEnd(widths.file)}  ${item.unsure ? `unsure: ${item.unsure}` : item.reason}`
  );
}

async function suggest(passedOptions: SuggestOptions): Promise<void> {
  const root = path.resolve(getCwd());
  const isAll = passedOptions[ALL_OPTION] === true;
  const { files, tsconfig, packageFolders, dependencies } = await readSuggestFiles(root);
  const web = (await takesBrowserRoad(root)) ? dependencies : undefined;
  const graph = screenGraph({ files, tsconfig, web });
  const written = scenesOn() ? writtenScenes(files, tsconfig) : undefined;

  const factsFile = passedOptions[FACTS_OPTION];
  if (factsFile) {
    const facts = screenFacts(graph, factsFileOf(root, factsFile), written);
    if (!facts) {
      throwError({
        message: `${factsFile} is not a component file of the app in ${root}: run \`npx sherlo suggest\` to list the files to ask about.`,
      });
      return;
    }
    process.stdout.write(
      passedOptions[JSON_OPTION]
        ? `${JSON.stringify(facts, null, 2)}\n`
        : `${factsLines(facts, isAll).join('\n')}\n`
    );
    return;
  }

  const [{ history, shallow }, variants] = await Promise.all([
    gitHistory(root, packageFolders),
    missingVariants(
      root,
      files.filter((file) => !isOfPackage(file.path))
    ),
  ]);
  const { scenesOfNoScreen, ...result } = suggestItems({
    graph,
    history,
    variants,
    scenes: written,
  });
  const sceneNotes = written && {
    scenesOfNoScreen,
    emptyFields: emptyFields(written.modules),
    listProblems: listProblems(root, written),
  };

  if (passedOptions[JSON_OPTION]) {
    const printed = { ...result, ...sceneNotes, shallow, historyRead: history !== undefined };
    process.stdout.write(`${JSON.stringify(printed, null, 2)}\n`);
    return;
  }

  const shown = isAll ? result.items : topOfEachKind(result.items, TOP);
  const widths = {
    name: Math.max(0, ...shown.map((item) => nameOf(item).length)),
    file: Math.max(0, ...shown.map((item) => item.file.length)),
  };
  const more = (count: number) =>
    count > 0 ? [`And ${count} more: npx sherlo suggest --all`] : [];
  const section = (title: string, lines: string[]) => {
    if (lines.length === 0) return [];
    const first = isAll ? lines : lines.slice(0, TOP);
    return ['', title, ...first.map((text) => `  ${text}`), ...more(lines.length - first.length)];
  };

  const lines = [
    '',
    'Test next',
    ...shown.map((item, index) => line(index + 1, item, widths)),
    ...more(result.items.length - shown.length),
  ];
  if (sceneNotes) {
    lines.push(
      ...section(
        'Fake data that is empty in every scene, by field name',
        sceneNotes.emptyFields.map(
          ({ field, values, file, line: at }) => `${field}: ${values.join(', ')}  ${file}:${at}`
        )
      ),
      ...section(
        `To fix in ${COVERAGE_LIST}`,
        sceneNotes.listProblems.map(({ line: at, what }) => (at ? `line ${at}: ${what}` : what))
      ),
      ...section('Scenes the code ties to no screen', sceneNotes.scenesOfNoScreen)
    );
  }
  lines.push('');
  if (!history) lines.push('Could not read git history, so the order ignores it.');
  else if (shallow) lines.push('history may be cut: shallow clone');
  const { wrappers, shownParts } = result;
  lines.push(
    `Left out: ${wrappers} ${wrappers === 1 ? 'wrapper' : 'wrappers'}, ` +
      `${shownParts} ${shownParts === 1 ? 'part' : 'parts'} already shown.`
  );
  if (shown.length > 0) lines.push('About one screen: npx sherlo suggest --facts <file>');
  process.stdout.write(`${lines.join('\n')}\n`);
}

export default suggest;
