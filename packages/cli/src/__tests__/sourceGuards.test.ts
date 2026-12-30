/**
 * The rules the source of this repository holds, checked by reading it.
 *
 * The first cases are about doors: a command reaches the world only through `src/seams/`, because a
 * read written straight into a command answers from the machine a pose ran on and the screen still
 * looks right. The door rules live in the root `.oxlintrc.json` (the `packages/cli/src/**`
 * override); this file names every exception to them with its reason, so a new one is a visible
 * decision. The later cases are about exits, temporary files, the words of the source and the
 * pull request checks.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { parse } from '@babel/parser';
import type * as babel from '@babel/types';
import fg from 'fast-glob';
import { describe, expect, it } from 'vitest';
import { toPosixPath } from '../helpers';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const CLI_SRC = path.join(REPO_ROOT, 'packages/cli/src');

/** Every file under a folder, `__tests__` and installed or generated folders left out. */
function filesUnder(folder: string, left = new Set(['__tests__', 'node_modules'])): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return left.has(entry.name) ? [] : filesUnder(full, left);
    return [full];
  });
}

/** The TypeScript the tool ships. */
function shippedSourceFiles(folder = CLI_SRC): string[] {
  return filesUnder(folder).filter(
    (file) => /\.tsx?$/.test(file) && !/\.(test\.tsx?|d\.ts)$/.test(file)
  );
}

/** `file:line` of every line of the files that the check answers for, with what it answers. */
function linesFound(files: string[], root: string, check: (line: string) => string[]): string[] {
  return files.flatMap((file) =>
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) =>
        check(line).map((found) => `${toPosixPath(path.relative(root, file))}:${index + 1}${found}`)
      )
  );
}

const DOOR_RULES = [
  'no-restricted-imports',
  'doors/no-require-of-a-door',
  'no-restricted-globals',
  'no-restricted-properties',
];

type Door = 'sdk-client' | 'fetch' | 'node-core' | 'fs-root';

/** `file` is relative to the CLI's `src`. */
type DoorViolation = { file: string; door: Door };

/** A finding's own words say which door it is - the rule objects never state it directly. */
function doorOf(ruleId: string, words: string): Door {
  if (words.includes('A file read outside the project folder seam')) return 'fs-root';
  if (ruleId === 'no-restricted-globals') return 'fetch';
  if (words.includes('@sherlo/sdk-client')) return 'sdk-client';
  return 'node-core';
}

/**
 * Every door a module outside the seams opens, with no exception applied: the tree is linted with
 * the door rules of the root `.oxlintrc.json` alone, read off the real config so there is one
 * definition of them.
 */
function doorsOpened(): DoorViolation[] {
  const rootConfig = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, '.oxlintrc.json'), 'utf8'));
  const doorOverride = (rootConfig.overrides as { files: string[]; rules?: object }[]).find(
    (o) => o.files.length === 1 && o.files[0] === 'packages/cli/src/**/*.ts'
  );
  if (!doorOverride?.rules) {
    throw new Error('the root .oxlintrc.json has no door rules for packages/cli/src/**/*.ts');
  }

  const configFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'doors-census-'));
  const configFile = path.join(configFolder, '.oxlintrc.json');
  fs.writeFileSync(
    configFile,
    JSON.stringify({
      categories: { correctness: 'off' },
      plugins: ['eslint'],
      jsPlugins: [{ name: 'doors', specifier: path.join(REPO_ROOT, '.oxlint/doors-plugin.js') }],
      rules: doorOverride.rules,
    })
  );

  let printed: string;
  try {
    const oxlint = path.join(path.dirname(require.resolve('oxlint/package.json')), 'bin', 'oxlint');
    printed = execFileSync(
      process.execPath,
      [oxlint, '-c', configFile, '--format', 'json', '--no-ignore', 'packages/cli/src'],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );
  } catch (failure) {
    // oxlint exits 1 when it finds an error: the findings are the point, on stdout all the same.
    printed = (failure as { stdout: string }).stdout;
  } finally {
    fs.rmSync(configFolder, { recursive: true, force: true });
  }

  const diagnostics: { code: string; message: string; help?: string; filename: string }[] =
    JSON.parse(printed).diagnostics;

  return diagnostics.flatMap((diagnostic) => {
    const file = toPosixPath(path.relative(CLI_SRC, path.resolve(REPO_ROOT, diagnostic.filename)));
    const ruleId = diagnostic.code
      .replace(/^eslint\((.*)\)$/, '$1')
      .replace(/^(\w+)\((.*)\)$/, '$1/$2');
    const outside = !/(^|\/)(seams|__tests__)\//.test(file) && file.endsWith('.ts');
    if (!outside || !DOOR_RULES.includes(ruleId)) return [];
    return [{ file, door: doorOf(ruleId, `${diagnostic.message} ${diagnostic.help ?? ''}`) }];
  });
}

/** A whole folder, or (with no trailing slash) one file, allowed to open a door. */
const DOOR_EXCEPTIONS: { at: string; door: Door; reason: string }[] = [
  { at: 'commands/pose/', door: 'fs-root', reason: 'the devtools that install the seams' },
  {
    at: 'commands/test/bundleSidecar.ts',
    door: 'fs-root',
    reason:
      "reads the CLI's own package.json (walking up from __dirname) to report its own version, not the project's",
  },
  {
    at: 'helpers/runShellCommand/executeCommand.ts',
    door: 'node-core',
    reason:
      'the live half of the workstation seam, reached only from its seam or from another live half',
  },
  {
    at: 'helpers/runShellCommand/tryToFixPermissionAndRetryOnce.ts',
    door: 'node-core',
    reason:
      'the live half of the workstation seam, reached only from its seam or from another live half',
  },
];

/**
 * Every module that is the live implementation of a seam, or is called only from inside one, with
 * its seam. Some open a door themselves (also named above); the rest sit on the only path to one,
 * so a stray importer of them is as unposable as a stray importer of the door. The barrels are
 * listed beside the file they re-export, because `import './x'` resolves to `x/index.ts`.
 */
const LIVE_HALF_SET: { file: string; seam: string }[] = [
  { file: 'seams/uploadBuild.ts', seam: 'nativeBuild' },
  {
    file: 'helpers/uploadOrPrintBinaryReuse/uploadBuild/getBuildData/getBuildData.ts',
    seam: 'nativeBuild',
  },
  {
    file: 'helpers/uploadOrPrintBinaryReuse/uploadBuild/getBuildData/compressDirectoryToTarGzip.ts',
    seam: 'nativeBuild',
  },
  { file: 'seams/uploadStagedArtifacts.ts', seam: 'nativeBuild' },
  { file: 'helpers/fingerprint/baseFingerprint.ts', seam: 'nativeBuild' },
  { file: 'seams/gateMetadata.ts', seam: 'nativeBuild' },
  { file: 'helpers/readBuiltAppSherloJson.ts', seam: 'nativeBuild' },
  {
    file: 'helpers/getValidatedBinariesInfoAndNextBuildIndex/getBinariesInfoAndNextBuildIndex/getLocalBinariesInfo/accessFileInArchive.ts',
    seam: 'nativeBuild',
  },
  {
    file: 'helpers/getValidatedBinariesInfoAndNextBuildIndex/getBinariesInfoAndNextBuildIndex/getLocalBinariesInfo/getLocalBinariesInfo.ts',
    seam: 'nativeBuild',
  },
  {
    file: 'helpers/getValidatedBinariesInfoAndNextBuildIndex/getBinariesInfoAndNextBuildIndex/getLocalBinariesInfo/index.ts',
    seam: 'nativeBuild',
  },
  { file: 'seams/buildBundle.ts', seam: 'bundler' },
  // The permission fix and the shell runner are the workstation seam's own live half, and the one
  // door every native build helper above shells out through.
  { file: 'helpers/runShellCommand/executeCommand.ts', seam: 'workstation' },
  { file: 'helpers/runShellCommand/tryToFixPermissionAndRetryOnce.ts', seam: 'workstation' },
  { file: 'helpers/runShellCommand/runShellCommand.ts', seam: 'workstation' },
  { file: 'helpers/runShellCommand/index.ts', seam: 'workstation' },
  { file: 'helpers/runExpoConfig.ts', seam: 'workstation' },
  { file: 'seams/getGitInfo.ts', seam: 'surroundings' },
];

/**
 * Files that reach into a live half for another reason than being one, with that reason: safe by
 * its own construction, or not yet routed through its seam. Widening this list is as visible a
 * decision as widening the door exceptions.
 */
const ALLOWED_ADDITIONAL_IMPORTERS: { file: string; of: string; reason: string }[] = [
  {
    file: 'seams/liveWorkstation.ts',
    of: 'helpers/runShellCommand/index.ts',
    reason:
      "is the workstation seam's own live half, split from seams/workstation.ts for length: a posed run installs the posed workstation and never reaches it",
  },
  {
    file: 'seams/liveInstall.ts',
    of: 'helpers/runShellCommand/index.ts',
    reason:
      "is the workstation seam's own live half, split from seams/liveWorkstation.ts for length: a posed run installs the posed workstation and never reaches it",
  },
  {
    file: 'seams/liveWorkstation.ts',
    of: 'helpers/runExpoConfig.ts',
    reason:
      "is the workstation seam's own live half: a posed run installs the posed workstation, whose readExpoConfig runs no command",
  },
  {
    file: 'commands/test/uploadOrPrintBinaryReuse/uploadOrPrintBinaryReuse.ts',
    of: 'seams/uploadBuild.ts',
    reason:
      "calls uploadBuild's shared retry/orchestration loop, but always supplies its own effects sourced from nativeBuild() in force - it never falls through to uploadBuild's real-machine default",
  },
  {
    file: 'commands/test/simRun.ts',
    of: 'seams/uploadStagedArtifacts.ts',
    reason:
      'calls putBuffer, which itself PUTs through nativeBuild().putBinary - a posed sim run sends nothing real',
  },
  {
    file: 'commands/test/webRun.ts',
    of: 'seams/uploadStagedArtifacts.ts',
    reason: 'calls putBuffer, which itself PUTs through nativeBuild().putBinary, as simRun does',
  },
  {
    file: 'commands/test/stageTheModuleMap.ts',
    of: 'seams/uploadStagedArtifacts.ts',
    reason:
      'calls putBuffer to stage a module map (the EAS hook and the local native build road both stage theirs through it), which itself PUTs through nativeBuild().putBinary - a posed run or hook sends nothing real',
  },
  {
    file: 'commands/test/bundleSidecar.ts',
    of: 'seams/buildBundle.ts',
    reason:
      'imports only getExpoSdkVersion, which reads app.json/package.json inside the project - never the spawning export',
  },
  {
    file: 'commands/test/suppliedBundle.ts',
    of: 'seams/buildBundle.ts',
    reason:
      'imports only inspectBundleArtifacts, which reads the supplied bundle file - never the spawning export',
  },
  {
    file: 'commands/test/registerBase.ts',
    of: 'helpers/fingerprint/baseFingerprint.ts',
    reason:
      'computes a fingerprint itself only when its caller omits baseFingerprintHash - the one non-exempt caller (uploadOrReuseBuildsAndRunTests.ts) always hands it the fingerprint its own caller took before the build, so this fallback is never reached',
  },
  {
    file: 'commands/test/registerBase.ts',
    of: 'seams/gateMetadata.ts',
    reason:
      "wraps extractGateMetadata as its own default effect, but the one non-exempt caller (uploadOrReuseBuildsAndRunTests.ts) always overrides it with nativeBuild()'s - this default is never reached",
  },
  {
    file: 'seams/appBuilder.ts',
    of: 'helpers/fingerprint/baseFingerprint.ts',
    reason:
      "imports only hashNativeFolderFiles, for the live half of the app builder seam itself - a posed run installs the posed app builder, which answers from the pose's nativeFolderFiles and never reaches it",
  },
  {
    file: 'seams/podTouchedFiles.ts',
    of: 'helpers/fingerprint/baseFingerprint.ts',
    reason:
      'imports only stripCocoapodsLine, a pure text function that reads no machine, so that the install check and the fingerprint drop the same line',
  },
  {
    file: 'commands/fingerprint/fingerprint.ts',
    of: 'helpers/fingerprint/baseFingerprint.ts',
    reason:
      'computes the fingerprint itself, not through nativeBuild(): a run posed down this road computes it for real',
  },
  {
    file: 'commands/test/stagedRun.ts',
    of: 'helpers/fingerprint/baseFingerprint.ts',
    reason:
      'computes the fingerprint itself, not through nativeBuild(): a run posed down this road computes it for real',
  },
  {
    file: 'commands/test/recordedBaseFingerprint.ts',
    of: 'helpers/fingerprint/baseFingerprint.ts',
    reason:
      'computes the fingerprint itself, not through nativeBuild(): a run posed down this road computes it for real',
  },
];

const parsedSources = new Map<string, babel.Statement[]>();

/**
 * The top-level statements of a TypeScript source, in written order. Each source is parsed once:
 * following names through the re-exports asks for the same files again and again.
 */
function statementsOf(text: string): babel.Statement[] {
  const statements =
    parsedSources.get(text) ??
    parse(text, { sourceType: 'module', plugins: ['typescript'] }).program.body;
  parsedSources.set(text, statements);
  return statements;
}

/** Every top-level `import ... from '...'` statement of a TypeScript source, in written order. */
function importsIn(text: string): babel.ImportDeclaration[] {
  return statementsOf(text).filter(
    (statement): statement is babel.ImportDeclaration => statement.type === 'ImportDeclaration'
  );
}

/**
 * The file under `src` a relative import reaches, following a folder's `index.ts`. Both file names
 * are relative to `src`.
 */
function importTarget(fromFile: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const base = path.posix.join(path.posix.dirname(fromFile), specifier);
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((candidate) =>
    fs.existsSync(path.join(CLI_SRC, candidate))
  );
}

const isLiveHalf = (file: string) => LIVE_HALF_SET.some((entry) => entry.file === file);

const nameOf = (node: babel.Identifier | babel.StringLiteral) =>
  node.type === 'Identifier' ? node.name : node.value;

const declaredNames = (declaration: babel.Declaration) =>
  declaration.type === 'VariableDeclaration'
    ? declaration.declarations.map((one) => (one.id as babel.Identifier).name)
    : [(declaration as { id: babel.Identifier }).id.name];

/** The statements of a file under `src`. */
const statementsAt = (file: string) =>
  statementsOf(fs.readFileSync(path.join(CLI_SRC, file), 'utf8'));

/** The files a name passes on its way out of `file`: that one first, its declarer last. */
function wayOfName(file: string, name: string): string[] | undefined {
  for (const statement of statementsAt(file)) {
    if (statement.type === 'ExportDefaultDeclaration' && name === 'default') return [file];
    if (statement.type === 'ExportAllDeclaration' && name !== 'default') {
      const target = importTarget(file, statement.source.value);
      const rest = target && wayOfName(target, name);
      if (rest) return [file, ...rest];
    }
    if (statement.type !== 'ExportNamedDeclaration') continue;
    if (statement.declaration && declaredNames(statement.declaration).includes(name)) return [file];
    const specifier = statement.specifiers.find((one) => nameOf(one.exported) === name);
    if (!specifier) continue;
    const local = specifier.type === 'ExportSpecifier' ? specifier.local.name : name;
    const from = statement.source
      ? { source: statement.source.value, name: local }
      : importedAs(file, local);
    const target = from && importTarget(file, from.source);
    if (!target) return [file];
    return [file, ...(wayOfName(target, from.name) ?? [target])];
  }
  return undefined;
}

/** Where `file` imports `local` from, and the name it has there. */
function importedAs(file: string, local: string) {
  for (const statement of statementsAt(file)) {
    if (statement.type !== 'ImportDeclaration') continue;
    const specifier = statement.specifiers.find((one) => one.local.name === local);
    if (!specifier) continue;
    const name = specifier.type === 'ImportSpecifier' ? nameOf(specifier.imported) : 'default';
    return { source: statement.source.value, name };
  }
  return undefined;
}

/** The live halves a file taken whole reaches: itself, or those behind its re-exports. */
function liveHalvesBehind(file: string): string[] {
  if (isLiveHalf(file)) return [file];
  return statementsAt(file).flatMap((statement) => {
    const source =
      statement.type === 'ExportAllDeclaration' || statement.type === 'ExportNamedDeclaration'
        ? statement.source
        : undefined;
    const next = source && importTarget(file, source.value);
    return next ? liveHalvesBehind(next) : [];
  });
}

/**
 * The live halves an import of `target` reaches. Each name is followed through the re-exports, so
 * a folder's door in between hides nothing.
 */
function liveHalvesReached(
  target: string,
  specifiers: babel.ImportDeclaration['specifiers']
): string[] {
  if (specifiers.length === 0) return liveHalvesBehind(target);
  return specifiers.flatMap((specifier) => {
    if (specifier.type === 'ImportNamespaceSpecifier') return liveHalvesBehind(target);
    const name =
      specifier.type === 'ImportDefaultSpecifier' ? 'default' : nameOf(specifier.imported);
    const first = (wayOfName(target, name) ?? [target]).find(isLiveHalf);
    return first ? [first] : [];
  });
}

/**
 * Every import of one init source that reaches the shell runner: one naming `runShellCommand`,
 * whatever module it names (a folder's index re-exports it), or one reaching a live half.
 */
function shellRunnerImports(file: string, text: string): string[] {
  return importsIn(text)
    .filter((statement) => {
      const namesTheRunner = statement.specifiers.some(
        (specifier) =>
          specifier.type === 'ImportSpecifier' &&
          specifier.imported.type === 'Identifier' &&
          specifier.imported.name === 'runShellCommand'
      );
      const target = importTarget(file, statement.source.value);
      const reaches = target && liveHalvesReached(target, statement.specifiers).length > 0;
      return namesTheRunner || reaches;
    })
    .map((statement) => `${file}: ${text.slice(statement.start ?? 0, statement.end ?? 0)}`);
}

/**
 * Which live halves each file imports, by value: `import type`, whole or per name, is erased before
 * anything runs, so it carries no command to a door.
 */
function valueImportEdges(): { from: string; to: string }[] {
  return shippedSourceFiles().flatMap((filePath) => {
    const from = toPosixPath(path.relative(CLI_SRC, filePath));
    return importsIn(fs.readFileSync(filePath, 'utf8')).flatMap((statement) => {
      const target = importTarget(from, statement.source.value);
      const values = statement.specifiers.filter(
        (specifier) => specifier.type !== 'ImportSpecifier' || specifier.importKind !== 'type'
      );
      const takesAValue =
        statement.importKind !== 'type' && (statement.specifiers.length === 0 || values.length > 0);
      if (!target || !takesAValue) return [];
      return liveHalvesReached(target, values)
        .filter((to) => to !== from)
        .map((to) => ({ from, to }));
    });
  });
}

describe('every door is a seam', () => {
  it('the named exceptions are exactly the modules a pose can never reach - the devtools - each with its reason', () => {
    const opened = doorsOpened();
    const covers = (exception: (typeof DOOR_EXCEPTIONS)[number], violation: DoorViolation) =>
      exception.door === violation.door &&
      (exception.at.endsWith('/')
        ? violation.file.startsWith(exception.at)
        : violation.file === exception.at);

    const unnamed = opened.filter((v) => !DOOR_EXCEPTIONS.some((e) => covers(e, v)));
    expect(unnamed, 'name each in DOOR_EXCEPTIONS with its reason, or close the door').toEqual([]);

    const unused = DOOR_EXCEPTIONS.filter((e) => !opened.some((v) => covers(e, v)));
    expect(unused, 'nothing needs these exceptions - drop them').toEqual([]);
    expect(DOOR_EXCEPTIONS.filter((e) => !e.reason)).toEqual([]);
  });

  it('no init module reaches the shell runner outside the workstation seam, even through a re-export', () => {
    const initSource = (file: string) => fs.readFileSync(path.join(CLI_SRC, file), 'utf8');
    const reaches = shippedSourceFiles(path.join(CLI_SRC, 'commands/init'))
      .map((file) => toPosixPath(path.relative(CLI_SRC, file)))
      .flatMap((file) => shellRunnerImports(file, initSource(file)));

    // CONTROL: the scan sees the import setup's pod install was once written with, so an empty
    // list below means a clean tree, not a blind scan.
    expect(
      shellRunnerImports(
        'commands/init/dependencies/installSherlo.ts',
        "import { getCwd, runShellCommand } from '../../../helpers';"
      )
    ).toHaveLength(1);
    // CONTROL: a live half taken through a folder's door is seen under any name.
    expect(
      shellRunnerImports(
        'commands/init/dependencies/installSherlo.ts',
        "import { runExpoConfig as readConfig } from '../../../helpers';"
      )
    ).toHaveLength(1);

    expect(
      reaches,
      'add the act to src/seams/workstation.ts and call it through workstation()'
    ).toEqual([]);

    // CONTROL: a name a file imports and then exports on its own line is followed to its declarer.
    expect(wayOfName('seams/workstation.ts', 'liveWorkstation')).toEqual([
      'seams/workstation.ts',
      'seams/liveWorkstation.ts',
    ]);

    // And the SDK install is the seam's act, by name.
    expect(initSource('commands/init/dependencies/installSherlo.ts')).toMatch(
      /workstation\(\)\s*\.\s*addPackage\(/
    );
  });

  it('each live half is reached only from its seam or from another live half', () => {
    const edges = valueImportEdges();

    const strays = LIVE_HALF_SET.flatMap(({ file, seam }) =>
      edges
        .filter(
          ({ from, to }) =>
            to === file &&
            from !== `seams/${seam}.ts` &&
            !isLiveHalf(from) &&
            !ALLOWED_ADDITIONAL_IMPORTERS.some((a) => a.file === from && a.of === file)
        )
        .map(({ from }) => `${from} imports ${file}, the live half of ${seam}`)
    );
    expect(strays, 'route each through its seam, or name it with its reason').toEqual([]);

    const unused = ALLOWED_ADDITIONAL_IMPORTERS.filter(
      (a) => !edges.some(({ from, to }) => from === a.file && to === a.of)
    );
    expect(unused, 'no such import exists - drop these').toEqual([]);
    expect(ALLOWED_ADDITIONAL_IMPORTERS.filter((a) => !a.reason)).toEqual([]);
  });
});

/** Files allowed to end the process bare, and why. */
const PRINTS_NOTHING_BEFORE_ITS_EXIT = new Map([
  ['helpers/exitAfterOutput.ts', 'it is the exit that waits'],
  ['seams/deviceState.ts', 'it ends on a signal after cleanup and prints nothing'],
  ['seams/localCaptures.ts', 'it ends on a signal after cleanup and prints nothing'],
]);

/** The parts of the repository that hold source, tests and fixtures. */
const PUBLIC_SOURCE_PATHS = [
  'packages/cli',
  'packages/react-native-storybook',
  'contracts',
  'actions',
  '.oxlint',
  'action.yml',
];
const GENERATED_FOLDERS = new Set(['node_modules', 'dist', '.gradle', '.cxx', 'Pods', '.devine']);
const TEXT_FILE =
  /\.(tsx?|jsx?|mjs|cjs|json|md|ya?ml|txt|cmake|kt|java|swift|m|mm|h|cpp|gradle|podspec)$/;

/** Words of how Sherlo plans its own work, which this public repository never speaks. */
const INTERNAL_WORDS: { name: string; pattern: RegExp }[] = [
  { name: 'a ruling, decision or note of the operator', pattern: /(?<![.\w])[Oo]perator\b/ },
  { name: 'an epic', pattern: /\b[Ee]pic [a-z][a-z0-9]*(-[a-z0-9]+)+/ },
  { name: 'a plan-layer note', pattern: /PLAN-LAYER|PROTOTYPE/ },
  { name: 'a build item or task', pattern: /\b[Bb]uild (item|task)\b/ },
  { name: 'the content department', pattern: /[Cc]ontent department/ },
  { name: 'a book page', pattern: /\([a-z][a-z0-9-]* \/ [A-Z]/ },
];

describe('the source of the repository', () => {
  // On a pipe, a bare exit right after a print can cut the output in the middle.
  it('no bare process.exit after output', () => {
    const files = shippedSourceFiles().filter(
      (file) => !PRINTS_NOTHING_BEFORE_ITS_EXIT.has(toPosixPath(path.relative(CLI_SRC, file)))
    );
    const bare = linesFound(files, CLI_SRC, (line) => (/\bprocess\.exit\(/.test(line) ? [''] : []));

    expect(bare, 'route each of these through exitAfterOutput').toEqual([]);
  });

  // A fixed path under the system temp folder is shared by every push that runs at once, and one
  // push removes it from under another.
  it('temporary files are written only in our own folder', () => {
    const shared = linesFound(shippedSourceFiles(), CLI_SRC, (line) => {
      const column = line.search(/path\.join\(\s*os\.tmpdir\(\)/);
      return column === -1 || /mkdtemp(Sync)?\(\s*$/.test(line.slice(0, column)) ? [] : [''];
    });

    expect(shared, 'make a folder with mkdtemp and write inside it').toEqual([]);
  });

  it('shipped source names nothing internal', () => {
    const publicFiles = PUBLIC_SOURCE_PATHS.flatMap((sourcePath) => {
      const full = path.join(REPO_ROOT, sourcePath);
      return fs.statSync(full).isDirectory() ? filesUnder(full, GENERATED_FOLDERS) : [full];
    }).filter((file) => TEXT_FILE.test(file) && file !== __filename);

    const named = linesFound(publicFiles, REPO_ROOT, (line) =>
      INTERNAL_WORDS.filter(({ pattern }) => pattern.test(line)).map(({ name }) => ` names ${name}`)
    );
    const owed = linesFound(shippedSourceFiles(), REPO_ROOT, (line) =>
      /PLAN-LAYER STOP|build task/.test(line) ? [' leaves work to a later task'] : []
    );

    expect([...owed, ...named]).toEqual([]);
  });
});

const WORKFLOWS = path.join(REPO_ROOT, '.github/workflows');
const workflowText = fs.readFileSync(path.join(WORKFLOWS, 'pr_checks.yml'), 'utf8');

/** The workflow without its comment lines, so a comment never satisfies or breaks a rule. */
const workflow = workflowText
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .join('\n');

const triggers = workflow.slice(workflow.search(/^on:/m), workflow.search(/^jobs:/m));
const jobsSection = workflow.slice(workflow.search(/^jobs:\s*$/m));
const jobIds = [...jobsSection.matchAll(/^ {2}(\S+):\s*$/gm)].map((match) => match[1]);

/** The text of one job, from its id line to the next job (or the end of the file). */
function jobText(jobId: string): string {
  const start = jobsSection.search(new RegExp(`^ {2}${jobId}:\\s*$`, 'm'));
  const rest = jobsSection.slice(start + 1);
  const nextJob = rest.search(/^ {2}\S+:\s*$/m);
  return nextJob === -1 ? rest : rest.slice(0, nextJob);
}

describe('the pull request checks workflow', () => {
  it('one final check waits for every package job', () => {
    expect(jobIds[jobIds.length - 1]).toBe('checks');
    expect(jobIds.filter((jobId) => jobId === 'checks')).toHaveLength(1);
    expect(jobText('checks')).toMatch(/^ {4}needs: \[package-checks\]\s*$/m);
    // No name: key, so GitHub shows the job as exactly `checks`.
    expect(jobText('checks')).not.toMatch(/^ {4}name:/m);
  });

  it('the final check always runs and fails when a package job failed or was cancelled', () => {
    const finalJob = jobText('checks');
    expect(finalJob).toMatch(/^ {4}if: \$\{\{ always\(\) \}\}\s*$/m);
    expect(finalJob).toContain("join(needs.*.result, ' ')");
    expect(finalJob).toContain('failure');
    expect(finalJob).toContain('cancelled');
    expect(finalJob).toContain('exit 1');
    // This repository's checks run on drafts too.
    expect(workflowText).not.toMatch(/draft/i);
  });

  it('the checks run on every push to a pull request, drafts included', () => {
    expect(triggers).toMatch(/^ {2}pull_request:/m);
    expect(triggers).not.toMatch(/types:/);
  });

  it('type checks run after the pinned Bun is installed', () => {
    const job = jobText('package-checks');
    const setupBun = job.indexOf('oven-sh/setup-bun@v2');
    expect(setupBun).toBeGreaterThan(job.indexOf('./scripts/init-env.sh'));
    expect(job).toContain('bun-version-file: node_modules/@sherlo-io/dev-tools/.bun-version');
    expect(job.indexOf('yarn sherlo-dev type-check ${{ matrix.package.dir }}')).toBeGreaterThan(
      setupBun
    );
    expect(job.indexOf('yarn sherlo-dev type-check contracts')).toBeGreaterThan(setupBun);
    expect(workflow).not.toMatch(/tsc --noEmit/);
  });

  it('the checks also start by hand', () => {
    expect(triggers).toMatch(/^ {2}workflow_dispatch:/m);
    expect(triggers).toMatch(/^ {2}pull_request:/m);
    expect(workflow).toContain('run: ./scripts/init-env.sh');
  });

  it('only the release holds the app key, and no workflow reaches another repository of ours', () => {
    const github = path.resolve(WORKFLOWS, '..');
    const files = fg.sync('**/*.yml', { cwd: github }).map((file) => ({
      name: path.basename(file),
      text: fs.readFileSync(path.join(github, file), 'utf8'),
    }));
    const namesOf = (matching: RegExp) =>
      files.filter(({ text }) => matching.test(text)).map(({ name }) => name);

    expect(namesOf(/SHERLO_BOT_PRIVATE_KEY/)).toEqual(['release-sherlo-packages.yml']);
    expect(namesOf(/(repos\/|github\.com\/|repository:\s*)sherlo-io\//)).toEqual([]);
  });
});
