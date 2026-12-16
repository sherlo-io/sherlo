import fs from "fs";
import os from "os";
import path from "path";
import { stripVTControlCharacters } from "util";
import { afterEach, describe, expect, it, vi } from "vitest";

const projectRoot = vi.hoisted(() => ({ path: "" }));
vi.mock("../../../../helpers/getCwd", () => ({ default: () => projectRoot.path }));

import { renderNextSteps } from "../../../../render/initNextSteps";
import storybookSetup from "../storybookSetup";

/** THE STORYBOOK NEXT STEP, BY THE STORYBOOK THE PROJECT HAD. */

const REGISTERS_ROOT =
  "import { registerRootComponent } from 'expo';\nregisterRootComponent(StorybookUIRoot);\n";
const PLAIN_INDEX = "export default StorybookUIRoot;\n";

function appWith(files: Record<string, string>): void {
  projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-storybook-setup-"));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(projectRoot.path, name)), { recursive: true });
    fs.writeFileSync(path.join(projectRoot.path, name), content);
  }
}

/** The next steps as printed, without colours, for the Storybook the project had. */
function nextStepsFor(storybook: Parameters<typeof renderNextSteps>[0]["storybook"]): string {
  return stripVTControlCharacters(
    renderNextSteps({
      storybook,
      storyListUnreadable: null,
      leftOutStory: null,
      storybookFolder: ".rnstorybook",
      storybookIndexFile: ".rnstorybook/index.ts",
      hasStartFile: true,
      storybookRootName: "StorybookUIRoot",
      storybookMainFile: ".rnstorybook/main.ts",
      storiesFolder: "src",
      rootRegistration: { registers: "main" },
      rootComponent: { file: "App.tsx", found: true },
      scenesAppEntry: null,
      reader: "person",
    }).join("\n"),
  );
}

afterEach(() => {
  fs.rmSync(projectRoot.path, { recursive: true, force: true });
});

describe("the Storybook next step", () => {
  it("after installing Storybook, the first step recommends replacing its example stories", () => {
    appWith({ ".rnstorybook/index.ts": REGISTERS_ROOT });
    expect(storybookSetup()).toBe("registers-root");

    const printed = nextStepsFor("example-stories");

    expect(printed).toContain("1. Replace the example stories");
    expect(printed.indexOf("Replace the example stories")).toBeLessThan(
      printed.indexOf("Run your first visual test"),
    );
  });

  it("shows no Storybook step when .rnstorybook/index registers the app's root", () => {
    appWith({ ".rnstorybook/index.ts": REGISTERS_ROOT });
    expect(storybookSetup()).toBe("registers-root");

    const printed = nextStepsFor("default-setup");

    expect(printed).not.toContain("Let Sherlo open Storybook");
    expect(printed).not.toContain("Replace the example stories");
    expect(printed).toContain("Run your first visual test");
  });

  it("a registering call that sits only in a comment of the index does not count as a setup", () => {
    appWith({
      ".rnstorybook/index.ts": "// registerRootComponent(StorybookUIRoot);\n" + PLAIN_INDEX,
    });
    expect(storybookSetup()).toBe("not-started");
  });

  it("the first index file in extension order decides, though a later one registers the root", () => {
    appWith({ ".rnstorybook/index.ts": PLAIN_INDEX, ".rnstorybook/index.js": REGISTERS_ROOT });
    expect(storybookSetup()).toBe("not-started");
  });

  it("asks to give Sherlo access in the app, or to switch to the default setup, when Storybook renders from the app", () => {
    appWith({
      ".rnstorybook/index.ts": PLAIN_INDEX,
      "App.tsx": "import StorybookUIRoot from './.rnstorybook';\nexport default StorybookUIRoot;\n",
    });
    expect(storybookSetup()).toBe("renders-in-app");

    const printed = nextStepsFor("old-setup");

    expect(printed).toContain(
      "Storybook starts from your app's code, so Sherlo can't open it alone.",
    );
    expect(printed).toContain("a) Entry-point swapping (Storybook's default, recommended)");
    expect(printed).toContain("b) In-app integration");
  });

  it("sees the app that renders Storybook from a module file such as App.mjs", () => {
    appWith({
      ".rnstorybook/index.ts": PLAIN_INDEX,
      "App.mjs": "import StorybookUIRoot from './.rnstorybook';\nexport default StorybookUIRoot;\n",
    });

    expect(storybookSetup()).toBe("renders-in-app");
  });
});
