/**
 * The pods already installed in an iOS folder are built from as they are, without another
 * `pod install`, only when they match the lockfile and link Sherlo.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { installedPodsAreCurrent } from "..";

let iosFolder: string;

beforeEach(() => {
  iosFolder = fs.mkdtempSync(path.join(os.tmpdir(), "installed-pods-"));
});
afterEach(() => {
  fs.rmSync(iosFolder, { recursive: true, force: true });
});

/** What CocoaPods writes for a configuration whose app links the Sherlo pod. */
const LINKED = 'OTHER_LDFLAGS = $(inherited) -ObjC -l"sherlo-react-native-storybook"\n';

/** The header and framework search paths name every pod, whether or not the app links it. */
const ONLY_SEARCHED = [
  'FRAMEWORK_SEARCH_PATHS = "${PODS_CONFIGURATION_BUILD_DIR}/sherlo-react-native-storybook"',
  'HEADER_SEARCH_PATHS = "${PODS_ROOT}/Headers/Public/sherlo-react-native-storybook"',
  'OTHER_LDFLAGS = $(inherited) -ObjC -l"other"',
  "",
].join("\n");

type Pods = {
  debug?: string;
  release?: string;
  /** The lockfile `pod install` left in Pods/; none when the pods are not installed. */
  manifest?: string;
  /** The configurations the build is about to use. */
  configurations?: string[];
};

it.each<[string, boolean, Pods]>([
  ["linked everywhere, lockfiles equal", true, { debug: LINKED, release: LINKED }],
  [
    "a configuration named in another case, the pod written with underscores",
    true,
    {
      release: 'OTHER_LDFLAGS = -framework "sherlo_react_native_storybook"\n',
      configurations: ["RELEASE"],
    },
  ],
  ["release not linked", false, { debug: LINKED, release: ONLY_SEARCHED }],
  ["a configuration the pods have no file for", false, { debug: LINKED }],
  ["the manifest is stale", false, { debug: LINKED, release: LINKED, manifest: "PODS: old\n" }],
  ["not installed", false, { manifest: undefined }],
])(
  "pods are current only when Sherlo is linked and the lockfiles match: %s",
  (_, current, pods) => {
    const { debug, release, configurations = ["Debug", "Release"] } = pods;
    const manifest = "manifest" in pods ? pods.manifest : "PODS: one\n";
    const support = "Pods/Target Support Files/Pods-App/Pods-App";
    writeFile("Podfile.lock", "PODS: one\n");
    if (manifest) writeFile("Pods/Manifest.lock", manifest);
    if (debug) writeFile(`${support}.debug.xcconfig`, debug);
    if (release) writeFile(`${support}.release.xcconfig`, release);

    expect(installedPodsAreCurrent(iosFolder, configurations)).toBe(current);
  },
);

function writeFile(relativePath: string, content: string) {
  const filePath = path.join(iosFolder, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}
