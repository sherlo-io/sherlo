/**
 * THE VERSION OF A PACKAGE node_modules HOLDS, as the app check (./checkProject) needs it: or the
 * refusal that says why there is none.
 */
import { throwError } from "../../../helpers";
import { hasCoreVersion } from "../../../helpers/isPackageVersionCompatible";
import { renderPackagesNotInstalled } from "../../../render/initAppRefusals";
import { packageManagerCommand } from "../helpers";
import { findInstalledPackageJsonPath } from "../requirements/findPackageJsonPaths";
import getPackageVersion, {
  InstalledPackageUnreadableError,
} from "../requirements/getPackageVersion";

/**
 * The version node_modules holds. A package package.json lists but node_modules lacks means the
 * dependencies were never installed, and the refusal gives the install command.
 *
 * A VERSION SETUP CANNOT READ (react-native's package.json says "0.88") is refused the way an
 * unreadable package.json is, naming the version, with the install that writes it again: never the unexpected error the version comparison would throw.
 */
export async function installedVersionOrRefuse(packageName: string): Promise<string> {
  const version = getPackageVersion(packageName);
  if (version && hasCoreVersion(version)) return version;
  if (version) {
    return throwError({
      type: "unexpected",
      error: new InstalledPackageUnreadableError(
        findInstalledPackageJsonPath(packageName) ?? packageName,
        "A version needs three numbers (major.minor.patch).",
        { packageName, version },
      ),
    });
  }

  return throwError(
    renderPackagesNotInstalled({
      packageName,
      installCommand: await packageManagerCommand("install"),
    }),
  );
}
