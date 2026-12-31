import fs from 'fs';
import path from 'path';
import { SHERLO_TEMP_DATA_FILENAME, SHERLO_TEMP_DIRECTORY } from '../constants';

/** The lines that keep the project's own scenes, in `.sherlo/scenes/`, committed. */
const SCENES_KEPT = '!/scenes/\n!/scenes/**\n';

/** Hides the whole folder, this file too: a command that only keeps its record leaves git clean. */
export const HIDDEN_FOLDER_GITIGNORE = '*\n';

/** Everything ignored but the file itself and `data.json`: it leaves the scenes out too. */
const ALL_BUT_DATA_IGNORED = `*\n!.gitignore\n!${SHERLO_TEMP_DATA_FILENAME}\n`;

/** What `.sherlo/.gitignore` says in a project that keeps scenes there. */
const SCENES_FOLDER_GITIGNORE = `${ALL_BUT_DATA_IGNORED}${SCENES_KEPT}`;

/** The files Sherlo lays in a project without scenes. */
const GITIGNORES_WITHOUT_SCENES = [HIDDEN_FOLDER_GITIGNORE, ALL_BUT_DATA_IGNORED];

/**
 * The project's `.sherlo/` folder, made when it is missing, with its `.gitignore` - the one writer
 * of both. Everything in it is a run's own output, save `data.json` and the project's scenes.
 *
 * Without a `.sherlo/scenes/` folder, `gitignoreWhenMissing` is laid only when there is no
 * `.gitignore`. One that is there is left alone, but for Sherlo's own that hides the whole folder:
 * a command that needs `data.json` to reach EAS brings it over.
 */
export function makeProjectSherloFolder(
  projectRoot: string,
  gitignoreWhenMissing = ALL_BUT_DATA_IGNORED
): string {
  const sherloFolder = path.join(projectRoot, SHERLO_TEMP_DIRECTORY);
  fs.mkdirSync(sherloFolder, { recursive: true });

  const gitignorePath = path.join(sherloFolder, '.gitignore');
  if (fs.existsSync(path.join(sherloFolder, 'scenes'))) {
    keepScenesCommitted(gitignorePath);
  } else if (
    !fs.existsSync(gitignorePath) ||
    fs.readFileSync(gitignorePath, 'utf8') === HIDDEN_FOLDER_GITIGNORE
  ) {
    fs.writeFileSync(gitignorePath, gitignoreWhenMissing);
  }

  return sherloFolder;
}

/**
 * Lays the `.gitignore` when it is missing, and replaces one Sherlo laid before there were scenes.
 * One the developer changed keeps every line of theirs: when it ignores everything and says nothing
 * of scenes, the lines that keep them are added after theirs.
 */
function keepScenesCommitted(gitignorePath: string): void {
  if (!fs.existsSync(gitignorePath)) {
    fs.writeFileSync(gitignorePath, SCENES_FOLDER_GITIGNORE);
    return;
  }

  const written = fs.readFileSync(gitignorePath, 'utf8').replace(/\r\n/g, '\n');
  if (GITIGNORES_WITHOUT_SCENES.includes(written)) {
    fs.writeFileSync(gitignorePath, SCENES_FOLDER_GITIGNORE);
  } else if (/^\*$/m.test(written) && !written.includes('scenes')) {
    fs.appendFileSync(gitignorePath, `${written.endsWith('\n') ? '' : '\n'}${SCENES_KEPT}`);
  }
}
