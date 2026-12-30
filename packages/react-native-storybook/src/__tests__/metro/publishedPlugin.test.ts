/**
 * The bundler plugin as the package publishes it: scripts/buildMetroPlugin.sh builds it into a
 * folder of this test's own, and plain Node loads what came out.
 */
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vm from 'vm';
import { promisify } from 'util';

const run = promisify(execFile);
const PACKAGE_ROOT = path.resolve(__dirname, '../../..');
const pkgJson = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'));

const BUNDLES = [
  'withStorybook',
  'detectStorybookSetup',
  'mockSpecifierTransformer',
  'sherloBuild',
  'xcodeProject',
  'sherloLine',
];
const PUBLISHED = [...BUNDLES, 'polyfill'].map((name) => `${name}.js`);

let outputDir: string;
const published = (file: string) => fs.readFileSync(path.join(outputDir, file), 'utf8');

beforeAll(async () => {
  outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-dist-metro-'));
  await run('bash', ['scripts/buildMetroPlugin.sh', outputDir], { cwd: PACKAGE_ROOT });
});

afterAll(() => fs.rmSync(outputDir, { recursive: true, force: true }));

it('builds every file the package publishes, minified and requiring no file of its own source', () => {
  const listed = (pkgJson.files as string[]).filter((file) => file.startsWith('dist-metro/'));
  expect(listed.map((file) => path.basename(file)).sort()).toEqual([...PUBLISHED].sort());
  expect(fs.readdirSync(outputDir).sort()).toEqual([...PUBLISHED].sort());
  // The readable sources are never published.
  expect((pkgJson.files as string[]).filter((file) => /^metro\/.*\.js$/.test(file))).toEqual([]);

  for (const file of PUBLISHED) {
    const source = published(file);
    // Minified: a readable source line is far shorter than a bundle's longest line.
    expect(Math.max(...source.split('\n').map((line) => line.length)), file).toBeGreaterThan(1000);
    expect(source, file).not.toMatch(/require\(["']\.\.?\//);
    // A customer's install cannot fetch our private packages: they are built in, never required.
    expect(source, file).not.toMatch(/require\(["']@sherlo-io\//);
  }

  // Metro loads this one in every transform worker, which must not load Metro's bundler again.
  expect(published('mockSpecifierTransformer.js')).not.toMatch(/metro\/(private|src)\//);

  // Storybook's generator is still found at run time: a bundler turns a literal require.resolve of
  // an external package into a module id.
  expect(published('withStorybook.js')).toMatch(
    /createRequire\(__filename\)\.resolve\(["']@storybook\/react-native\/scripts\/generate["']\)/
  );
});

it('loads with plain Node, and the files loaded on their own answer', async () => {
  const program = `
    const [dir, ...names] = process.argv.slice(1);
    const loaded = {};
    for (const name of names) loaded[name] = require(require('path').join(dir, name + '.js'));
    process.stdout.write(JSON.stringify({
      targets: loaded.xcodeProject.readNativeTargets(''),
      build: loaded.sherloBuild.readSherloBuild({ SHERLO_BUILD: 'off' }),
      attach: typeof loaded.sherloLine.attach,
      protocol: loaded.sherloLine.PROTOCOL_VERSION,
    }));
  `;
  const { stdout } = await run(process.execPath, ['-e', program, outputDir, ...BUNDLES]);

  expect(JSON.parse(stdout)).toEqual({
    targets: [],
    build: 'off',
    attach: 'function',
    protocol: 1,
  });
});

it('the polyfill runs as a bare script, where no module or require exists', () => {
  const sandbox: Record<string, unknown> = {};
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;

  expect(() => vm.runInNewContext(published('polyfill.js'), sandbox)).not.toThrow();
  expect(published('polyfill.js')).not.toMatch(/module\.exports|__nccwpck_require__/);
});
