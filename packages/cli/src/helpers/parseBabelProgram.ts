import { parse } from '@babel/parser';
import type * as babel from '@babel/types';

/** The program of a JavaScript, TypeScript or JSX file's text, or null when it does not parse. */
function parseBabelProgram(code: string): babel.Program | null {
  try {
    return parse(code, { sourceType: 'unambiguous', plugins: ['typescript', 'jsx'] }).program;
  } catch {
    return null;
  }
}

export default parseBabelProgram;
