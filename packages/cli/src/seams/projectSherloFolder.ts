import fs from 'fs';
import path from 'path';
import { SHERLO_TEMP_DATA_FILENAME, SHERLO_TEMP_DIRECTORY } from '../constants';

/** The lines that keep the project's own scenes, in `.sherlo/scenes/`, committed. */
const SCENES_KEPT = '!/scenes/\n!/scenes/**\n';

/** Everything ignored but the file itself and `data.json`: it leaves the scenes out too. */
const ALL_BUT_DATA_IGNORED = `*\n!.gitignore\n!${SHERLO_TEMP_DATA_FILENAME}\n`;

/** What the project's `.sherlo/.gitignore` says. */
const SHERLO_FOLDER_GITIGNORE = `${ALL_BUT_DATA_IGNORED}${SCENES_KEPT}`;

/** The files earlier versions wrote. */
const EARLIER_GITIGNORES = ['*\n', ALL_BUT_DATA_IGNORED];

/**
 * The project's `.sherlo/` folder, made when it is missing, with its `.gitignore` - the one writer
 * of both. Everything in it is a run's own output, save `data.json` and the project's scenes.
 */
export function makeProjectSherloFolder(projectRoot: string): string {
  const sherloFolder = path.join(projectRoot, SHERLO_TEMP_DIRECTORY);
  fs.mkdirSync(sherloFolder, { recursive: true });
  keepScenesCommitted(path.join(sherloFolder, '.gitignore'));

  return sherloFolder;
}

/**
 * Lays the `.gitignore` when it is missing, and replaces one an earlier version wrote. One the
 * developer changed keeps every line of theirs: when it ignores everything and says nothing of
 * scenes, the lines that keep them are added after theirs.
 */
function keepScenesCommitted(gitignorePath: string): void {
  if (!fs.existsSync(gitignorePath)) {
    fs.writeFileSync(gitignorePath, SHERLO_FOLDER_GITIGNORE);
    return;
  }

  const written = fs.readFileSync(gitignorePath, 'utf8').replace(/\r\n/g, '\n');
  if (EARLIER_GITIGNORES.includes(written)) {
    fs.writeFileSync(gitignorePath, SHERLO_FOLDER_GITIGNORE);
  } else if (/^\*$/m.test(written) && !written.includes('scenes')) {
    fs.appendFileSync(gitignorePath, `${written.endsWith('\n') ? '' : '\n'}${SCENES_KEPT}`);
  }
}
