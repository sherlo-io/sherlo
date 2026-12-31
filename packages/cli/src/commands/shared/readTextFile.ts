import fs from 'fs';
import path from 'path';
import { projectFiles } from '../../seams';

/** The words a command reads from `--file`, trimmed: piped in (`-`), or the file it names. */
function readTextFile(file: string): string {
  if (file === '-') return fs.readFileSync(0, 'utf8').trim();
  return fs.readFileSync(path.resolve(projectFiles().root(), file), 'utf8').trim();
}

export default readTextFile;
