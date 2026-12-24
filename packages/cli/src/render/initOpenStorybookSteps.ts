/**
 * WHAT `sherlo init` PRINTS TO LET SHERLO OPEN STORYBOOK: the two ways to start an app's Storybook,
 * with the code to add on the screen.
 *
 * Pure, like everything under ./: state in, print-call arguments out.
 */
import chalk from "chalk";
import path from "path";
import {
  modeImportLine,
  startFileBranch,
  wholeStartFile,
} from "../commands/init/storybookAccess/startFileBranch";
import { importPath, renderCode, renderStorybookIndexFile } from "./initLines";
import { quoted } from "./quotedText";

/**
 * The file the app's root component is in, relative to the app's folder. `found` is false when the
 * app has none of the usual files; `file` is then the most common place, the import path's base.
 */
export interface RootComponentFile {
  file: string;
  found: boolean;
}

/**
 * How Storybook's root is registered, so the app's native code opens it
 * (../commands/init/steps/rootRegistration). `main`: Expo's `registerRootComponent`, which registers
 * the name "main". `named`: `AppRegistry.registerComponent` under the name the native code opens;
 * `inAppJson` when app.json's `name` is that name, so the code imports it rather than repeating it.
 */
export type RootRegistration =
  | { registers: "main" }
  | { registers: "named"; name: string; inAppJson: boolean };

/** The line registering `componentName` under the name the native code opens (`name`, written out). */
export function namedRegistrationCall(name: string, componentName: string): string {
  return `AppRegistry.registerComponent(${quoted(name)}, () => ${componentName});`;
}

/**
 * The two steps that let Sherlo open Storybook, for an app whose Storybook starts from its own code
 * (`oldSetupStep`) and one whose Storybook is installed but never started (`notStartedStep`): the same
 * two choices each, with their code on the screen.
 */
export function renderOpenStorybookSteps({
  storybookFolder,
  storybookIndexFile,
  hasStartFile,
  storybookRootName,
  rootRegistration,
  rootComponent,
  scenesAppEntry,
}: {
  /** The app's Storybook folder, or null when setup found none (see `renderNextSteps`). */
  storybookFolder: string | null;
  storybookIndexFile: string | null;
  hasStartFile: boolean;
  storybookRootName: string | null;
  rootRegistration: RootRegistration;
  rootComponent: RootComponentFile;
  scenesAppEntry: string | null;
}) {
  // EVERY LINE OF BOTH CHOICES IS ON THE SCREEN: the code to add, the file it
  // goes in, and what to remove - no docs link, which an agent rarely opens.
  // THE NAME THE NATIVE CODE OPENS decides the code: a bare app with Expo modules that calls
  // registerRootComponent registers "main" and crashes at launch (proven on device).
  // THE NAME STORYBOOK'S INDEX EXPORTS, read off its own `export default` line,
  // never assumed: a start file the steps print whole exports StorybookUIRoot. With no such line,
  // the code holds a stand-in and the words say what it stands for.
  const knownRootName = storybookIndexFile && !hasStartFile ? "StorybookUIRoot" : storybookRootName;
  const rootName = knownRootName ?? "Storybook";
  const registration =
    rootRegistration.registers === "main"
      ? {
          imports: ["import { registerRootComponent } from 'expo';"],
          call: `registerRootComponent(${rootName});`,
        }
      : // With no index file found, the path to app.json is unknown: the name is written out.
        rootRegistration.inAppJson && storybookIndexFile
        ? {
            imports: [
              "import { AppRegistry } from 'react-native';",
              // From the index's folder to app.json in the app's folder, however deep the folder is.
              `import { name as appName } from '${importPath(path.posix.dirname(storybookIndexFile), "app.json")}';`,
            ],
            call: `AppRegistry.registerComponent(appName, () => ${rootName});`,
          }
        : {
            imports: ["import { AppRegistry } from 'react-native';"],
            call: namedRegistrationCall(rootRegistration.name, rootName),
          };
  // WITH SCENES ON, THE REGISTRATION IS BRANCHED, as setup writes it into a start file that has one
  // (../commands/init/storybookAccess/startFileBranch): a scene launches in testing mode and needs
  // the app, so a start file registering Storybook alone cannot launch it.
  // IMPORTS AT THE TOP, THE REGISTRATION AT THE END, so each goes where it compiles.
  const registrationImports = [
    ...registration.imports,
    ...(scenesAppEntry ? [modeImportLine(true)] : []),
  ];
  const registrationEnd = scenesAppEntry
    ? startFileBranch(registration.call, scenesAppEntry)
    : [registration.call];
  // THE IMPORT PATH GOES FROM THE ROOT COMPONENT'S FILE, so the line names the file setup found,
  // never a guess. With none found it names no file, and a comment says which file the path is
  // from: the most common place, so the path is right for most apps and checkable for the rest.
  const storybookImport = `import ${rootName} from '${storybookFolder ? importPath(path.posix.dirname(rootComponent.file), storybookFolder) : "<your Storybook folder>"}';`;
  // ONE GENERAL FORM FOR EVERY APP: isStorybookMode is fixed when the app loads, so
  // the app's default export can pick on it; one example line fits every way an app exports.
  const pickLine = `     ${renderCode(`export default isStorybookMode ? ${rootName} : App;`)}`;
  // BOTH CHOICES WORK ON EVERY APP: Sherlo's build is Storybook alone either way, so an app that
  // exports its routes for the server builds it too.
  const keepSetupChoice = (removesOldRender: boolean) => [
    chalk.bold("b) In-app integration"),
    // A FOLDER WITH NO START FILE gets the file the import below loads, as a missing Storybook
    // folder gets it (./initFixes storybookFolderFiles): without it the import cannot resolve.
    ...(storybookIndexFile && !hasStartFile
      ? [
          `   Create ${storybookIndexFile}:`,
          ...renderStorybookIndexFile().map((line) => (line ? `     ${line}` : "")),
        ]
      : []),
    // THE APP'S OWN SWITCH STAYS, and Sherlo's mode becomes its condition: nothing is removed and
    // imported again. An app with no switch gets one, with Storybook's import beside it.
    ...(removesOldRender
      ? [
          "   Keep your Storybook switch, and let Sherlo turn it on:",
          `     ${renderCode(modeImportLine(true))}`,
          "   Use isStorybookMode as its condition, for example:",
        ]
      : [
          rootComponent.found
            ? `   At the top of ${rootComponent.file}, add:`
            : "   At the top of your root component's file, add:",
          `     ${renderCode(modeImportLine(true))}`,
          `     ${renderCode(rootComponent.found || !storybookFolder ? storybookImport : `${storybookImport} // path from ${rootComponent.file}`)}`,
          "   Then let isStorybookMode pick its default export, for example:",
        ]),
    pickLine,
  ];
  // EACH CHOICE IS A BLOCK: its name bold and alone on its line, a blank line between the two, so
  // the eye finds a) and b) before reading either. NO UPGRADE ON ANY SUPPORTED VERSION: Sherlo's
  // withStorybook does the swap, so the registration opens Storybook on 9.0 as on 10 (proven on
  // device, Expo and bare).
  const defaultSetupChoice = (removesOldRender: boolean) => [
    // WHY RECOMMENDED, IN TWO WORDS: it is what a new Storybook sets up.
    chalk.bold("a) Entry-point swapping (Storybook's default, recommended)"),
    // A FOLDER WITH NO START FILE gets the whole file, as setup would write it (registered under
    // Storybook mode with scenes on), never an addition to a file that isn't there.
    ...(storybookIndexFile && !hasStartFile
      ? [
          `   Create ${storybookIndexFile}:`,
          ...wholeStartFile(registration.imports, registration.call, scenesAppEntry).map((line) =>
            line ? `     ${renderCode(line)}` : "",
          ),
        ]
      : [
          `   At the top of ${storybookIndexFile ?? "your Storybook folder's index file"}, add:`,
          ...registrationImports.map((line) => `     ${renderCode(line)}`),
          knownRootName
            ? "   At the end of it, add:"
            : `   At the end of it, add this, with the component this file exports in place of ${rootName}:`,
          ...registrationEnd.map((line) => `     ${renderCode(line)}`),
        ]),
    ...(removesOldRender
      ? ["   Then remove your app's own Storybook switch, so it always renders your app."]
      : []),
  ];
  // THE SAME TWO CHOICES whether or not the app starts Storybook; only the reason Sherlo can't open
  // it alone differs, and code to remove exists only where an app file was seen importing the
  // Storybook folder (../commands/init/steps/storybookSetup).
  const openStorybookStep = (
    reason: string,
    { removesOldRender }: { removesOldRender: boolean },
  ) => ({
    title: "Let Sherlo open Storybook",
    content: [
      `${reason} Pick one:`,
      "",
      ...defaultSetupChoice(removesOldRender),
      "",
      ...keepSetupChoice(removesOldRender),
    ],
  });
  const notStartedStep = openStorybookStep(
    "Storybook is installed, but your app doesn't start it yet, so Sherlo can't open it.",
    { removesOldRender: false },
  );
  const oldSetupStep = openStorybookStep(
    "Storybook starts from your app's code, so Sherlo can't open it alone.",
    { removesOldRender: true },
  );

  return { notStartedStep, oldSetupStep };
}
