import fs from 'fs';
import path from 'path';
import { SHERLO_TEMP_DATA_FILENAME, SHERLO_TEMP_DIRECTORY } from '../constants';

/** What the project's `.sherlo/.gitignore` says: ignore everything but itself and `data.json`. */
const SHERLO_FOLDER_GITIGNORE = `*\n!.gitignore\n!${SHERLO_TEMP_DATA_FILENAME}\n`;

/**
 * The project's `.sherlo/` folder, made when it is missing, with its `.gitignore` laid when that
 * is missing - the one writer every file the tool keeps in the project goes through. A
 * `.gitignore` that is there is the developer's, and is never written over.
 */
export function makeProjectSherloFolder(projectRoot: string): string {
  const sherloFolder = path.join(projectRoot, SHERLO_TEMP_DIRECTORY);
  fs.mkdirSync(sherloFolder, { recursive: true });

  const gitignorePath = path.join(sherloFolder, '.gitignore');
  if (!fs.existsSync(gitignorePath)) fs.writeFileSync(gitignorePath, SHERLO_FOLDER_GITIGNORE);

  return sherloFolder;
}
