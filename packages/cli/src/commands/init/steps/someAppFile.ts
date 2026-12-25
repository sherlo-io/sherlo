/**
 * IS THERE A FILE OF THE APP'S OWN THAT MATCHES? Walks the project except the folders no one writes
 * app code in: installed packages, git, the native projects, and the app's Storybook folder
 * (../../../seams/storybookFolder: `.rnstorybook`, or `.storybook` kept from Storybook 8), where Storybook keeps
 * its own files and example stories. Stops at the first match.
 */
import path from 'path';
import getCwd from '../../../seams/getCwd';
import findInFiles from '../../../helpers/findInFiles';
import storybookFolder from '../../../seams/storybookFolder';

const SKIPPED_FOLDERS = new Set(['node_modules', '.git', 'ios', 'android']);

function someAppFile(matches: (filePath: string) => boolean): boolean {
  const appFolder = getCwd();
  const storybookFolderName = storybookFolder();
  const storybookPath = storybookFolderName ? path.join(appFolder, storybookFolderName) : null;

  return (
    findInFiles(
      appFolder,
      (folderPath) =>
        SKIPPED_FOLDERS.has(path.basename(folderPath)) || folderPath === storybookPath,
      (filePath) => (matches(filePath) ? true : null)
    ) === true
  );
}

export default someAppFile;
