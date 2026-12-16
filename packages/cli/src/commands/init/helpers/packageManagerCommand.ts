import { getCwd } from "../../../helpers";
import { managerCommand } from "../dependencies/installCommands";
import detectPackageManager from "./detectPackageManager";

/**
 * A command in the project's own package manager, as a refusal shows it: `yarn add x`, not `npm
 * install x` for a Yarn project. Detected from the project, like the SDK install.
 */
async function packageManagerCommand(
  intent: "install" | "add",
  args: string[] = [],
): Promise<string> {
  return managerCommand(await detectPackageManager(getCwd()), intent, args);
}

export default packageManagerCommand;
