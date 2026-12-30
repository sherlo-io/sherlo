import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFileSync(resolve(root, file), 'utf8');
const yaml = read('actions/sherlo.yml');
const check = process.argv.includes('--check');

function sync(file, content) {
  const target = resolve(root, file);
  if (existsSync(target) && read(file) === content) return;
  if (check) {
    console.error(`${file} differs from actions/sherlo.yml. Run yarn workflow:sync`);
    process.exitCode = 1;
    return;
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function section(file, start, end, content) {
  const source = read(file);
  const from = source.indexOf(start);
  const to = source.indexOf(end);
  if (
    from < 0 ||
    to < from ||
    from !== source.lastIndexOf(start) ||
    to !== source.lastIndexOf(end)
  ) {
    throw new Error(`Expected one pair of workflow markers in ${file}`);
  }
  sync(file, source.slice(0, from + start.length) + '\n' + content + '\n' + source.slice(to));
}

sync('example/.github/workflows/sherlo.yml', yaml);

// The CLI renderer is also distributed as a standalone TS file.
const escaped = yaml.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${');
section(
  'packages/cli/src/render/initWorkflow.ts',
  '// Generated from actions/sherlo.yml by yarn workflow:sync',
  '// End generated workflow',
  'const TEMPLATE = `' + escaped + '`;'
);

// READMEs opt in by surrounding the example with this pair of HTML comments.
for (const file of ['README.md', 'actions/README.md']) {
  if (!existsSync(resolve(root, file)) || !read(file).includes('<!-- sherlo-workflow:')) continue;
  section(
    file,
    '<!-- sherlo-workflow:start -->',
    '<!-- sherlo-workflow:end -->',
    '\n```yaml\n' + yaml + '```\n'
  );
}
