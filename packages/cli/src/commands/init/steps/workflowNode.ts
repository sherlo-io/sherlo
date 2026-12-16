/**
 * THE NODE THE WORKFLOW RUNS IS THE ONE THE APP NAMES, never one setup picks. In the order asked:
 * a pin file (`.nvmrc` or `.node-version`) in the app's folder, the workspace's root or the
 * repository's root, which setup-node reads itself; else the major Volta pins or `devEngines` asks
 * for in a package.json; else the newest long-term-support major that `engines.node` allows; else
 * nothing, and the workflow keeps its own default.
 */
import fs from "fs";
import path from "path";
import toPosixPath from "../../../helpers/toPosixPath";
import { readProjectJson } from "../../../helpers/projectJson";
import type { NodeSetup } from "../../../render/initWorkflow";

const NODE_PIN_FILES = [".nvmrc", ".node-version"];

/** The long-term-support majors setup-node serves, newest first. */
const LTS_MAJORS = [24, 22, 20, 18];

/** Where the app lives, as absolute folders. */
type AppPlace = { appRoot: string; workspaceRoot: string; repositoryRoot: string };

/** The Node the app names, or undefined when it names none. */
export function readNodeSetup(place: AppPlace): NodeSetup | undefined {
  // In the order asked, each once: the app's folder, the workspace's root, the repository's root.
  const folders = [...new Set([place.appRoot, place.workspaceRoot, place.repositoryRoot])];

  for (const folder of folders) {
    const pinFile = NODE_PIN_FILES.find((name) => fs.existsSync(path.join(folder, name)));
    if (pinFile) {
      const fromRepositoryRoot = path.relative(place.repositoryRoot, path.join(folder, pinFile));
      return { file: toPosixPath(fromRepositoryRoot) };
    }
  }

  const packageJsons = folders.map((folder) => readProjectJson(folder, "package.json"));
  for (const packageJson of packageJsons) {
    const major = majorOf(packageJson?.volta?.node) ?? majorOf(devEnginesNode(packageJson));
    if (major !== undefined) return { version: major };
  }
  for (const packageJson of packageJsons) {
    const range = packageJson?.engines?.node;
    const major =
      typeof range === "string" ? LTS_MAJORS.find((lts) => majorIsInRange(lts, range)) : undefined;
    if (major !== undefined) return { version: major };
  }
  return undefined;
}

/** The version `devEngines.runtime` asks of Node: it is one runtime, or a list of them. */
function devEnginesNode(packageJson: any): unknown {
  const runtime = packageJson?.devEngines?.runtime;
  const runtimes: any[] = Array.isArray(runtime) ? runtime : [runtime];
  return runtimes.find((entry) => entry?.name === "node")?.version;
}

/** The major of a version a person wrote (`20.11.0`, `^20`, `>=20.1`), undefined for anything else. */
function majorOf(version: unknown): number | undefined {
  const major = typeof version === "string" ? /\d+/.exec(version)?.[0] : undefined;
  return major === undefined ? undefined : Number(major);
}

/**
 * Whether a major can satisfy an `engines.node` range, judged by the majors the range names:
 * `>=18`, `>18.2`, `<23`, `^20.19`, `~18`, `22.x`, `18 - 22`, and `||` between alternatives. The
 * minor and patch of a bound are not compared, as one major serves every minor setup-node offers.
 */
function majorIsInRange(major: number, range: string): boolean {
  const withoutHyphens = range.replace(/(\S+)\s+-\s+(\S+)/g, ">=$1 <=$2");
  // A comparison sign then spaces binds to the version after it, as npm reads `>= 22.11.0`.
  const withoutSpaces = withoutHyphens.replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1");
  return withoutSpaces.split("||").some((alternative) =>
    alternative
      .trim()
      .split(/\s+/)
      .every((comparator) => {
        const parts = /^(>=|<=|>|<|=|\^|~)?v?(\d+|x|\*)?(\.[^\s]*)?$/.exec(comparator);
        if (!parts || parts[2] === undefined || parts[2] === "x" || parts[2] === "*") return true;
        const [, comparison = "", named, rest] = parts;
        const bound = Number(named);
        const namesMore = rest !== undefined && /\d/.test(rest);
        if (comparison === ">=") return major >= bound;
        if (comparison === ">") return namesMore ? major >= bound : major > bound;
        if (comparison === "<=") return major <= bound;
        if (comparison === "<") return namesMore ? major <= bound : major < bound;
        return major === bound;
      }),
  );
}
