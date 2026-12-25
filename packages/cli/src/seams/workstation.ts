/**
 * THE WORKSTATION SEAM - the things `sherlo init` does TO this machine rather than reads off it.
 *
 *     live   - the package manager, run inside the project; the person at the keyboard.
 *     posed  - the pose's `workstation`: the package the manager answered with, and whether
 *              anybody was at the keyboard.
 *
 * `sherlo init` is the one command that ACTS on the machine. It runs the package manager to add
 * Sherlo. A machine that only has the pose has no registry to install from, so the install is
 * here, behind one answer, and the shipped code around it runs unforked: the spinners, the cancel
 * branch, every printed line.
 *
 * THE POSED HALF NEVER PRINTS, and that is the boundary: a pose answers only whether there is
 * somebody to ask. A pose that could put a byte on the screen would be supplying words, and a pose
 * may never supply a word.
 *
 * WHAT IS NOT HERE. The progress init reports rides ../seams/serverCalls (the pose's `api`
 * `trackCliInit`). WHICH package manager the project uses is no act: it is read from its files.
 *
 * ------------------------------------------------------------------------
 * WHY AN UNANSWERED INSTALL IS RECORDED AND NOT THROWN.
 *
 * The tool turns a failed install into its own refusal - "Sherlo couldn't be installed" - and ends
 * the run there. A posed install that threw
 * would therefore replace the screen the pose exists to show with the tool's install-failure
 * screen, and whoever read it would be looking at a product state the pose never described. So the
 * refusal is RECORDED, the run carries on, and the refusal block printed under the screen - with
 * exit 1 - is what says the pose owed an answer. It is the same reason ../seams/serverCalls
 * records rather than only throws.
 *
 * THE QUESTION IS THE OTHER WAY ROUND. A pose with no `workstation` is a terminal nobody sits at,
 * so the question "is somebody there" THROWS its refusal.
 *
 * THE FILES: ./workstationType says what the seam answers, ./liveWorkstation is the live half,
 * ./posedWorkstation the posed half, and ./installFailures what a failed install throws in both.
 * The live Storybook install is ./liveStorybookInstall, with ./storybookTrim for the files it
 * changes and ./asyncStorageRelease for the iOS version async-storage needs.
 */
import { liveWorkstation } from './liveWorkstation';
import type { Workstation } from './workstationType';

export { liveWorkstation };
export { posedWorkstation, type PosedWorkstation } from './posedWorkstation';
export type { StorybookLoader, Workstation } from './workstationType';

let installed: Workstation = liveWorkstation;

/** The workstation in force. */
export function workstation(): Workstation {
  return installed;
}

/** Install a workstation for the duration of one posed run; the returned function undoes it. */
export function installWorkstation(next: Workstation): () => void {
  const previous = installed;
  installed = next;
  return () => {
    installed = previous;
  };
}
