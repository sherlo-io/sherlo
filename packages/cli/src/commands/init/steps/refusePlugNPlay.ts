/**
 * THE REFUSAL OF A YARN 2+ APP THAT WOULD INSTALL WITH PLUG'N'PLAY, with the change that stops it.
 */
import fs from 'fs';
import path from 'path';
import { getCwd, throwError } from '../../../helpers';
import { renderPlugNPlay } from '../../../render/initAppRefusals';
import { readIfThere } from '../../../seams/iosConfiguration';
import { folderHoldingYarnLock } from '../helpers/detectPackageManager';

/**
 * YARN 2+ INSTALLS WITH PLUG'N'PLAY UNLESS A .yarnrc.yml SAYS OTHERWISE. Yarn reads every
 * .yarnrc.yml from the app's folder up, the nearest `nodeLinker:` winning, and with none it uses
 * pnp. So the answer comes from that setting, never from what an install left behind (.pnp.cjs):
 * an app with nothing installed yet gets it first, not an install that would change nothing. A
 * `nodeLinker: pnp` line is named to be changed; with none, the line is added to the .yarnrc.yml
 * beside yarn.lock, in Yarn's project folder.
 */
export function refusePlugNPlay(): void {
  let directory = path.resolve(getCwd());
  const { root } = path.parse(directory);
  while (true) {
    const yarnrc = path.join(directory, '.yarnrc.yml');
    const line = (readIfThere(yarnrc) ?? '').match(/^nodeLinker:.*$/m)?.[0];
    if (line) {
      if (!/^nodeLinker:\s*["']?pnp["']?\s*(#.*)?$/.test(line)) return;
      return throwError(
        renderPlugNPlay({
          yarnrc: path.relative(getCwd(), yarnrc),
          pnpLine: line.trim(),
          yarnrcExists: true,
        })
      );
    }
    if (directory === root) break;
    directory = path.dirname(directory);
  }

  const yarnrc = path.join(folderHoldingYarnLock(getCwd()) ?? getCwd(), '.yarnrc.yml');
  throwError(
    renderPlugNPlay({
      yarnrc: path.relative(getCwd(), yarnrc),
      pnpLine: null,
      yarnrcExists: fs.existsSync(yarnrc),
    })
  );
}
