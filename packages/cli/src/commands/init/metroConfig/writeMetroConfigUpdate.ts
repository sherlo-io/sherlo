import fs from 'fs';
import { generateCode, parseModule } from 'magicast';
import { parse as babelParse } from '@babel/parser';
import { WITH_STORYBOOK_IMPORT_RE } from './constants';
import { repointStorybookRequire, wrapExportedConfig } from './metroConfigAst';
import readMetroConfigCode from './readMetroConfigCode';

/**
 * Wires the Metro config for Sherlo, writing it only when it changed. `applied: false` means the
 * file's shape is one setup cannot read, and it was left untouched.
 */
async function writeMetroConfigUpdate(state: {
  path: string;
  content: string;
}): Promise<{ applied: boolean }> {
  const modified = rewriteMetroConfig(state.content);
  if (modified === null) return { applied: false };
  if (modified === state.content) return { applied: true };

  await fs.promises.writeFile(state.path, modified, 'utf-8');
  return { applied: true };
}

export default writeMetroConfigUpdate;

/**
 * THE METRO CONFIG, WIRED FOR SHERLO, or null when its shape is one setup cannot read. Pure, so the
 * project check asks it too, before the login, and refuses a config setup could not wire later.
 *
 *   - Storybook's own withStorybook is required or imported: that one line is pointed at Sherlo's,
 *     under the name the developer's calls use. Sherlo's includes Storybook's, so the calls stay
 *     as they are, another plugin around them included.
 *   - No withStorybook at all: the exported config is wrapped in Sherlo's withStorybook, and its
 *     require (or import, in an ES module) is added at the top. Storybook does not work without
 *     the wrapper, so setup adds it rather than stopping.
 *   - A config exported as a function, or one with no export setup can find, is left alone.
 */
export function rewriteMetroConfig(content: string): string | null {
  const code = readMetroConfigCode(content);
  if (code === null) return null;
  // Sherlo's older factory shape wraps Storybook's own withStorybook itself: repointing that
  // require would nest one wrapper in the other.
  if (code.wiredForSherlo) return content;

  let modified: string;
  try {
    const mod = parseModule(content);
    const body = (mod.$ast as any).body as any[];

    // A withStorybook from anywhere but Storybook's package is the developer's own: never wrapped twice.
    const isWired =
      repointStorybookRequire(body) || (!code.mentionsWithStorybook && wrapExportedConfig(body));
    if (!isWired) return null;

    modified = generateCode(mod).code;
  } catch {
    return null;
  }

  // Fallback: if the storybook import line is still present (AST rewrite missed it),
  // remove it via regex so we don't have a duplicate require.
  if (WITH_STORYBOOK_IMPORT_RE.test(modified)) {
    modified = modified.replace(WITH_STORYBOOK_IMPORT_RE, '').replace(/\n\n+/g, '\n\n').trimStart();
  }

  // Recast's printer drops the file's final newline: the result ends with one exactly when the
  // file it read did.
  const inputEndsWithNewline = content.endsWith('\n');
  if (inputEndsWithNewline && !modified.endsWith('\n')) modified += '\n';
  if (!inputEndsWithNewline) modified = modified.replace(/\n+$/, '');

  // The lines the rewrite added end with a plain newline: a file written on Windows keeps CRLF.
  if (content.includes('\r\n')) modified = modified.replace(/\r?\n/g, '\r\n');

  try {
    babelParse(modified, { sourceType: 'unambiguous', plugins: ['typescript', 'jsx'] });
  } catch {
    return null;
  }

  return modified;
}
