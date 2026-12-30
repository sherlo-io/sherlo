/**
 * scripts/layMocking.js, which copies the built mocking engine into the SDK: here from a made-up
 * package into an empty SDK folder, both in a temporary folder.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { LAID_MOCKING, MUST_HOLD, layMocking } from '../../scripts/layMocking.js';

/** What the made-up package holds, and where each file belongs in the SDK. */
const LAID_FILES: Record<string, string> = {
  'dist/index.js': 'mocking-engine/index.js',
  'dist/index.d.ts': 'mocking-engine/index.d.ts',
  'dist/engine/clock.js': 'mocking-engine/engine/clock.js',
  'native/SherloMocking.xcframework/Info.plist': 'ios/SherloMocking.xcframework/Info.plist',
  'native/SherloMocking.xcframework/ios-arm64/libSherloMockingAnswers.a':
    'ios/SherloMocking.xcframework/ios-arm64/libSherloMockingAnswers.a',
  'native/SherloMocking.xcframework/ios-arm64/Headers/SherloMocking/SherloRequestAnswers.h':
    'ios/SherloMocking.xcframework/ios-arm64/Headers/SherloMocking/SherloRequestAnswers.h',
  'native/SherloMocking.xcframework/ios-arm64_x86_64-simulator/libSherloMockingAnswers.a':
    'ios/SherloMocking.xcframework/ios-arm64_x86_64-simulator/libSherloMockingAnswers.a',
  'native/SherloMocking.xcframework/ios-arm64_x86_64-simulator/Headers/SherloMocking/SherloRequestAnswers.h':
    'ios/SherloMocking.xcframework/ios-arm64_x86_64-simulator/Headers/SherloMocking/SherloRequestAnswers.h',
  'native/sherlo-mocking.jar': 'android/libs/sherlo-mocking.jar',
};

let folder: string;
let packageRoot: string;
let sdkRoot: string;

function writeFile(root: string, file: string, content: string) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), content);
}

const inSdk = (file: string) => path.join(sdkRoot, file);

function filesUnder(root: string): string[] {
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const found = path.join(root, entry.name);
    return entry.isDirectory() ? filesUnder(found) : [found];
  });
}

const filesInSdk = () =>
  filesUnder(sdkRoot)
    .map((file) => path.relative(sdkRoot, file))
    .sort();

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-lay-mocking-'));
  packageRoot = path.join(folder, 'package');
  sdkRoot = path.join(folder, 'sdk');
  fs.mkdirSync(sdkRoot);
  Object.keys(LAID_FILES).forEach((file) => writeFile(packageRoot, file, `made-up ${file}`));
  writeFile(packageRoot, 'dist/bundler/index.js', 'the bundler half');
});

afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

it('lays each part where the SDK looks for it, without the bundler half', () => {
  layMocking({ sdkRoot, packageRoot });

  expect(filesInSdk()).toEqual(Object.values(LAID_FILES).sort());
  for (const [from, to] of Object.entries(LAID_FILES)) {
    expect(fs.readFileSync(inSdk(to), 'utf8'), to).toBe(`made-up ${from}`);
  }
});

it('a file that holds the same bytes is not written again, a changed one is', () => {
  layMocking({ sdkRoot, packageRoot });
  const longAgo = new Date('2020-01-02T03:04:05.000Z');
  Object.values(LAID_FILES).forEach((file) => fs.utimesSync(inSdk(file), longAgo, longAgo));
  writeFile(packageRoot, 'dist/index.js', 'a newer engine');

  layMocking({ sdkRoot, packageRoot });

  const written = Object.values(LAID_FILES).filter(
    (file) => fs.statSync(inSdk(file)).mtimeMs !== longAgo.getTime()
  );
  expect(written).toEqual(['mocking-engine/index.js']);
  expect(fs.readFileSync(inSdk('mocking-engine/index.js'), 'utf8')).toBe('a newer engine');
});

it("removes what the package no longer carries, and leaves the SDK's own files alone", () => {
  layMocking({ sdkRoot, packageRoot });
  writeFile(sdkRoot, 'ios/SherloModule.mm', "the SDK's own");
  writeFile(sdkRoot, 'mocking-engine/bundler/index.js', 'laid by an earlier version');
  fs.rmSync(path.join(packageRoot, 'dist/engine/clock.js'));

  layMocking({ sdkRoot, packageRoot });

  const expected = Object.values(LAID_FILES).filter(
    (file) => file !== 'mocking-engine/engine/clock.js'
  );
  expect(filesInSdk()).toEqual([...expected, 'ios/SherloModule.mm'].sort());
});

it('refuses a package that lacks a part', () => {
  for (const { inPackage } of LAID_MOCKING) {
    const part = path.join(packageRoot, inPackage);
    const aside = path.join(folder, 'aside');
    fs.renameSync(part, aside);
    expect(() => layMocking({ sdkRoot, packageRoot }), inPackage).toThrow(
      `@sherlo-io/mocking carries no ${inPackage}: ${packageRoot}`
    );
    fs.renameSync(aside, part);
  }
});

it('refuses a package whose part lacks a file the SDK needs', () => {
  const insideAPart = Object.entries(LAID_FILES).filter(
    ([from, to]) => MUST_HOLD.includes(to) && !LAID_MOCKING.some((part) => part.inPackage === from)
  );
  // Every needed file but the jar, which is a whole part of its own.
  expect(insideAPart).toHaveLength(MUST_HOLD.length - 1);

  for (const [from, to] of insideAPart) {
    fs.rmSync(path.join(packageRoot, from));
    expect(() => layMocking({ sdkRoot, packageRoot }), from).toThrow(
      `@sherlo-io/mocking was laid without ${to}`
    );
    writeFile(packageRoot, from, `made-up ${from}`);
  }
});
