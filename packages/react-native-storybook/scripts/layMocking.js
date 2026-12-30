/**
 * LAY THE MOCKING ENGINE INTO THE SDK. The engine is @sherlo-io/mocking, a private package, so a
 * customer's install could never fetch it: the SDK carries its built files instead, and the package
 * is an exact devDependency.
 *
 * Run by the repository's own postinstall, so a fresh checkout type-checks and tests, and first in
 * `build` and `prepack`. The bundler half is not laid: the metro build (buildMetroPlugin.sh) inlines
 * it. None of the laid paths is committed: the root .gitignore holds every one.
 *
 * A file that already holds the same bytes is left alone, so two runs side by side disturb nobody.
 */
const fs = require('node:fs');
const path = require('node:path');

const SDK_ROOT = path.join(__dirname, '..');

/** What the package carries, and where each part goes in the SDK. */
const LAID_MOCKING = [
  { inPackage: 'dist', inSdk: 'mocking-engine', leftOut: ['bundler'] },
  { inPackage: 'native/SherloMocking.xcframework', inSdk: 'ios/SherloMocking.xcframework' },
  { inPackage: 'native/sherlo-mocking.jar', inSdk: 'android/libs/sherlo-mocking.jar' },
];

/** Files without which the SDK is broken in an app, though its pack would still succeed. */
const MUST_HOLD = [
  'mocking-engine/index.js',
  'mocking-engine/index.d.ts',
  'ios/SherloMocking.xcframework/Info.plist',
  ...['ios-arm64', 'ios-arm64_x86_64-simulator'].flatMap((slice) => [
    `ios/SherloMocking.xcframework/${slice}/libSherloMockingAnswers.a`,
    `ios/SherloMocking.xcframework/${slice}/Headers/SherloMocking/SherloRequestAnswers.h`,
  ]),
  'android/libs/sherlo-mocking.jar',
];

/** Every file under `from`, as a path relative to it; an empty path when `from` is itself a file. */
function filesUnder(from, leftOut = []) {
  if (fs.statSync(from).isFile()) return [''];
  return fs
    .readdirSync(from, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(from, path.join(entry.parentPath, entry.name)))
    .filter((file) => !leftOut.includes(file.split(path.sep)[0]));
}

function sameBytes(from, to) {
  return fs.existsSync(to) && fs.readFileSync(from).equals(fs.readFileSync(to));
}

function layMocking({ sdkRoot = SDK_ROOT, packageRoot } = {}) {
  const root =
    packageRoot ??
    path.dirname(require.resolve('@sherlo-io/mocking/package.json', { paths: [sdkRoot] }));

  for (const { inPackage, inSdk, leftOut } of LAID_MOCKING) {
    const from = path.join(root, inPackage);
    const to = path.join(sdkRoot, inSdk);
    if (!fs.existsSync(from)) throw new Error(`@sherlo-io/mocking carries no ${inPackage}: ${root}`);

    const files = filesUnder(from, leftOut);
    for (const file of files) {
      const target = path.join(to, file);
      if (sameBytes(path.join(from, file), target)) continue;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(from, file), target);
    }
    // What an earlier version laid and this one no longer carries.
    for (const stale of filesUnder(to).filter((file) => !files.includes(file))) {
      fs.rmSync(path.join(to, stale), { force: true });
    }
  }

  const missing = MUST_HOLD.filter((file) => !fs.existsSync(path.join(sdkRoot, file)));
  if (missing.length > 0) {
    throw new Error(`@sherlo-io/mocking was laid without ${missing.join(', ')}`);
  }
}

module.exports = { layMocking, LAID_MOCKING, MUST_HOLD };

if (require.main === module) layMocking();
