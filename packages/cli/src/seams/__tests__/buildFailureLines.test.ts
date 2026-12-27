/** WHAT A FAILED BUILD SHOWS, AND WHAT A POD INSTALL CHANGED. */
import fs from "fs";
import os from "os";
import path from "path";
import { expect, it } from "vitest";
import {
  buildLogLinesShown,
  filesTheInstallChanged,
  podInstallFailureLines,
  readPodTouchedFiles,
} from "..";

const LIMIT = 30;
const notes = (count: number) =>
  Array.from({ length: count }, (_, i) => `Note: warning number ${i}`);
const header = (i: number) =>
  `+ (NSDictionary *) stat${i}:(NSString *) path error:(NSError **) error;`;
const headers = (count: number) => Array.from({ length: count }, (_, i) => header(i));
const shownFor = (lines: string[]) => buildLogLinesShown(lines.join("\n"), LIMIT);

const R8 = "ERROR: R8: Missing class com.example.Foo";
const UNDECLARED = "/ios/App/File.m:12:5: error: use of undeclared identifier 'x'";
const EXPECTED = "/ios/Pods/Foo/Foo.m:30:1: error: expected } at end of input";
const NO_HEADER = "/ios/App/File.m:3:10: fatal error: 'Missing.h' file not found";
const LINKER = "clang: error: linker command failed with exit code 1 (use -v to see invocation)";
const PREBUILD = "Error: [android.dangerous]: Path to google-services.json is not defined.";

/** A log, and the lines it must show first. */
const LOGS: [what: string, log: string[], first: string[]][] = [
  [
    "Gradle's What went wrong block",
    [
      "> Task :webview:compileReleaseJavaWithJavac FAILED",
      "RNCWebView.java:117: error: cannot find symbol",
      "",
      "* What went wrong:",
      "Execution failed for task ':webview:compileReleaseJavaWithJavac'.",
      "> Compilation failed; see the compiler error output for details.",
      "* Try:",
      "> Run with --stacktrace option to get the stack trace.",
      ...notes(40),
    ],
    [
      "> Task :webview:compileReleaseJavaWithJavac FAILED",
      "RNCWebView.java:117: error: cannot find symbol",
      "* What went wrong:",
      "Execution failed for task ':webview:compileReleaseJavaWithJavac'.",
      "> Compilation failed; see the compiler error output for details.",
      "Note: warning number 15",
    ],
  ],
  ["R8 errors", [...notes(5), R8, ...notes(60)], [R8]],
  [
    "xcodebuild errors",
    [UNDECLARED, EXPECTED, ...notes(60), "** BUILD FAILED **"],
    [UNDECLARED, EXPECTED, "** BUILD FAILED **"],
  ],
  [
    "a compiler error among header selectors that say error:",
    [...headers(40), UNDECLARED, ...notes(40), "** BUILD FAILED **"],
    [UNDECLARED, "** BUILD FAILED **"],
  ],
  [
    "a missing header and a linker error",
    [...headers(20), NO_HEADER, ...notes(40), LINKER, ...notes(40)],
    [NO_HEADER, LINKER],
  ],
  [
    "a prebuild log",
    [...notes(40), "error: Prebuild failed", PREBUILD, ...notes(5)],
    ["error: Prebuild failed"],
  ],
];

it("a failed build shows its error lines", () => {
  for (const [what, log, first] of LOGS) {
    const shown = shownFor(log);
    expect(shown.slice(0, first.length), what).toEqual(first);
    expect(shown.length, what).toBeLessThanOrEqual(LIMIT);
    // The log's end follows the errors, unless its last line is one of them.
    expect(shown, what).toContain(log.at(-1));
  }
  expect(shownFor(LOGS.at(-1)![1])).toContain(PREBUILD);

  const repeated = shownFor([...Array(20).fill(UNDECLARED), ...notes(50)]);
  expect(repeated.filter((line) => line === UNDECLARED)).toHaveLength(1);
  expect(shownFor(notes(50))).toEqual(notes(50).slice(-LIMIT));

  expect(
    podInstallFailureLines({
      command: "pod install",
      exitCode: 1,
      logLines: [
        "Analyzing dependencies",
        "",
        "[!] Invalid `Podfile` file:",
        "undefined local variable or method `foo` for main:Object.",
        " #  from /app/ios/Podfile:12",
        "",
        "Unrelated later output",
      ],
    }),
  ).toEqual([
    "The pod install step failed: `pod install` exited with 1.",
    "[!] Invalid `Podfile` file:",
    "undefined local variable or method `foo` for main:Object.",
    "#  from /app/ios/Podfile:12",
  ]);
});

it("failed pod lines stop at 8", () => {
  const under = Array.from({ length: 12 }, (_, index) => `line ${index + 1}`);
  const lines = podInstallFailureLines({
    command: "pod install",
    logLines: ["[!] Invalid `Podfile` file:", ...under],
  });

  expect(lines).toEqual([
    "The pod install step failed: `pod install`.",
    "[!] Invalid `Podfile` file:",
    ...under.slice(0, 8),
  ]);
});

it("it says which project files pod install touched", () => {
  const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-pod-touched-"));
  try {
    fs.mkdirSync(path.join(projectRoot, "ios/App.xcodeproj"), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, "ios/Podfile.lock"), "PODS:\n");
    fs.writeFileSync(path.join(projectRoot, "ios/App.xcodeproj/project.pbxproj"), "// pbx\n");
    fs.writeFileSync(path.join(projectRoot, "ios/Podfile"), "platform :ios\n");
    expect([...readPodTouchedFiles(projectRoot).keys()]).toEqual([
      "ios/Podfile.lock",
      "ios/App.xcodeproj/project.pbxproj",
    ]);
  } finally {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  }

  const LOCK = "ios/Podfile.lock";
  const PROJECT = "ios/App.xcodeproj/project.pbxproj";
  const lock = (cocoapods: string, pod = "0.77.2") =>
    `PODS:\n  - React (${pod})\n\nCOCOAPODS: ${cocoapods}\n`;
  const changes = (before: Record<string, string>, after: Record<string, string>) => {
    const read = (files: Record<string, string>) =>
      new Map(Object.entries(files).map(([file, text]) => [file, Buffer.from(text)]));
    return filesTheInstallChanged({ before: read(before), after: read(after) });
  };

  expect(changes({ [LOCK]: lock("1.15.2") }, { [LOCK]: lock("1.17.0") })).toEqual({
    changed: [LOCK],
    changedInTheApp: [],
  });
  const changedInTheApp = (file: string) => ({ changed: [file], changedInTheApp: [file] });
  expect(changes({ [LOCK]: lock("1.15.2") }, { [LOCK]: lock("1.15.2", "0.77.3") })).toEqual(
    changedInTheApp(LOCK),
  );
  expect(changes({}, { [LOCK]: lock("1.15.2") })).toEqual(changedInTheApp(LOCK));
  expect(changes({ [PROJECT]: "a" }, { [PROJECT]: "b" })).toEqual(changedInTheApp(PROJECT));
  expect(changes({ [LOCK]: lock("1.15.2") }, { [LOCK]: lock("1.15.2") })).toEqual({
    changed: [],
    changedInTheApp: [],
  });
});
