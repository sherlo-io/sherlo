/**
 * LAY SHARED CODE INTO THE PACKAGES THAT SHIP IT.
 *
 *     node scripts/laySharedCode.js [package...]      every package when none is named
 *
 * Two sources are private, so a customer's install could never fetch them: @sherlo-io/mocking (the
 * mocking engine) and packages/scenes (what a scene is and how it is played). The SDK and
 * @sherlo/web carry copies instead. None is committed: the root .gitignore holds every laid path.
 *
 * Run by the repository's postinstall, and first in each package's `build` and `test` and in the
 * root's `typecheck` and `test:related`, so a change in packages/scenes is never tested against an
 * old copy.
 *
 * A file that already holds the same bytes is left alone, so two runs side by side disturb nobody.
 */
const fs = require('node:fs');
const path = require('node:path');

const PACKAGES_ROOT = path.join(__dirname, '..', 'packages');

/** What each package carries, and the files without which it is broken once installed. */
const LAID_CODE = {
  'react-native-storybook': {
    parts: [
      // The bundler half is not laid: the metro build (buildMetroPlugin.sh) inlines it.
      { source: 'mocking', from: 'dist', to: 'mocking-engine', leftOut: ['bundler'] },
      {
        source: 'mocking',
        from: 'native/SherloMocking.xcframework',
        to: 'ios/SherloMocking.xcframework',
      },
      {
        source: 'mocking',
        from: 'native/sherlo-mocking.jar',
        to: 'android/libs/sherlo-mocking.jar',
      },
      { source: 'scenes', to: 'src/builtIn/scenes' },
      // The bundler plugin runs in plain Node, unbuilt in our own tests, so it gets one CommonJS file.
      { source: 'scenes', to: 'metro/builtIn/scenes.js', asCommonJs: true },
    ],
    mustHold: [
      'mocking-engine/index.js',
      'mocking-engine/index.d.ts',
      'ios/SherloMocking.xcframework/Info.plist',
      ...['ios-arm64', 'ios-arm64_x86_64-simulator'].flatMap((slice) => [
        `ios/SherloMocking.xcframework/${slice}/libSherloMockingAnswers.a`,
        `ios/SherloMocking.xcframework/${slice}/Headers/SherloMocking/SherloRequestAnswers.h`,
      ]),
      'android/libs/sherlo-mocking.jar',
      'src/builtIn/scenes/index.ts',
    ],
  },
  web: {
    parts: [
      {
        source: 'mocking',
        from: 'dist',
        to: 'mocking-engine',
        // The phone's engine needs react-native.
        leftOut: ['bundler', 'index.js', 'index.d.ts'],
        // The engine is CommonJS, and @sherlo/web is a package of ES modules.
        added: { 'package.json': '{ "type": "commonjs" }\n' },
      },
      { source: 'scenes', to: 'src/builtIn/scenes' },
    ],
    mustHold: [
      ...['web', 'core'].flatMap((name) => [
        `mocking-engine/${name}.js`,
        `mocking-engine/${name}.d.ts`,
      ]),
      'src/builtIn/scenes/index.ts',
    ],
  },
};

/** The tests of packages/scenes, and the cases the players' own tests read straight from there. */
const SCENES_LEFT_OUT = ['__tests__', 'cases.ts'];

/** Every file under `from`, as a path relative to it; an empty path when `from` is itself a file. */
function filesUnder(from, leftOut = []) {
  if (fs.statSync(from).isFile()) return [''];
  return fs
    .readdirSync(from, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(from, path.join(entry.parentPath, entry.name)))
    .filter((file) => !leftOut.includes(file.split(path.sep)[0]));
}

/** What a part holds, by its path under the part's `to`. */
function readMocking({ from, leftOut, added = {} }, mockingRoot) {
  const folder = path.join(mockingRoot, from);
  if (!fs.existsSync(folder)) {
    throw new Error(`@sherlo-io/mocking carries no ${from}: ${mockingRoot}`);
  }
  return new Map([
    ...filesUnder(folder, leftOut).map((file) => [file, fs.readFileSync(path.join(folder, file))]),
    ...Object.entries(added).map(([file, text]) => [file, Buffer.from(text)]),
  ]);
}

function readScenes({ asCommonJs }, scenesRoot) {
  if (asCommonJs) {
    const sdkRoot = path.join(PACKAGES_ROOT, 'react-native-storybook');
    const { buildSync } = require(require.resolve('esbuild', { paths: [sdkRoot] }));
    const { outputFiles } = buildSync({
      absWorkingDir: scenesRoot,
      entryPoints: ['index.ts'],
      bundle: true,
      write: false,
      format: 'cjs',
      platform: 'node',
      target: 'node18',
      banner: { js: '// Built from packages/scenes by scripts/laySharedCode.js. Edit it there.' },
    });
    return new Map([['', Buffer.from(outputFiles[0].contents)]]);
  }
  return new Map(
    filesUnder(scenesRoot, SCENES_LEFT_OUT).map((file) => [
      file,
      Buffer.from(
        `// A copy of packages/scenes/src/${file}, laid by scripts/laySharedCode.js. Edit it there.\n` +
          fs.readFileSync(path.join(scenesRoot, file), 'utf8')
      ),
    ])
  );
}

/** Makes `to` hold exactly `files`. */
function lay(files, to) {
  for (const [file, bytes] of files) {
    const target = path.join(to, file);
    if (fs.existsSync(target) && fs.readFileSync(target).equals(bytes)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
  }
  // What an earlier run laid and the source no longer carries.
  for (const stale of filesUnder(to).filter((file) => !files.has(file))) {
    fs.rmSync(path.join(to, stale), { force: true });
  }
}

/** Lays into one package. The folders are named only by a test. */
function laySharedCode(
  packageName,
  {
    packageRoot = path.join(PACKAGES_ROOT, packageName),
    scenesRoot = path.join(PACKAGES_ROOT, 'scenes/src'),
    mockingRoot,
  } = {}
) {
  if (!LAID_CODE[packageName]) {
    throw new Error(
      `No shared code is laid into "${packageName}", only into ${Object.keys(LAID_CODE).join(', ')}`
    );
  }
  const { parts, mustHold } = LAID_CODE[packageName];
  const mocking =
    mockingRoot ??
    path.dirname(require.resolve('@sherlo-io/mocking/package.json', { paths: [packageRoot] }));

  for (const part of parts) {
    const files =
      part.source === 'mocking' ? readMocking(part, mocking) : readScenes(part, scenesRoot);
    lay(files, path.join(packageRoot, part.to));
  }

  const missing = mustHold.filter((file) => !fs.existsSync(path.join(packageRoot, file)));
  if (missing.length > 0) {
    throw new Error(`packages/${packageName} was laid without ${missing.join(', ')}`);
  }
}

module.exports = { laySharedCode, LAID_CODE };

if (require.main === module) {
  const named = process.argv.slice(2);
  for (const packageName of named.length > 0 ? named : Object.keys(LAID_CODE)) {
    laySharedCode(packageName);
  }
}
