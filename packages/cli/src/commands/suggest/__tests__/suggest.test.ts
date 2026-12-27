/**
 * `sherlo suggest`: what to test next, ranked from the app's code and its git history.
 */
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../__tests__/outsideWorld";
import { type ProjectFiles } from "../../../__tests__/outsideWorld/project";
import start from "../../../start";
import { suggest } from "../..";

let world: OutsideWorld;
let argv: string[];

beforeEach(async () => {
  world = await openOutsideWorld();
  argv = process.argv;
});

afterEach(async () => {
  process.argv = argv;
  await world.close();
});

/** A component that draws one thing or another, once for each of `states`. */
function component(name: string, states = 1, uses: string[] = []): string {
  const imports = uses.map((used) => `import { ${used} } from '../parts/${used}';`).join("\n");
  const choices = Array.from({ length: states }, (_, at) => `{props.on${at} ? <p /> : <i />}`);
  return `import React from 'react';
${imports}
export default function ${name}(props) {
  return <div>${choices.join("")}${uses.map((used) => `<${used} />`).join("")}</div>;
}
`;
}

const part = (name: string) => component(name).replace("export default", "export");

async function printedPlan(options: { all?: boolean } = {}) {
  const run = await world.run(() => suggest({ ...options, json: true }));
  return JSON.parse(run.output);
}

describe("sherlo suggest", () => {
  it("files that change and get reverted rank first", async () => {
    const app: ProjectFiles = {
      "app/Profile.tsx": component("Profile"),
      "app/Settings.tsx": component("Settings", 4),
      "app/About.tsx": component("About"),
      "src/parts/Card.tsx":
        "import React from 'react';\nexport const Card = ({ children }) => <div>{children}</div>;\n",
      "src/parts/Badge.tsx": part("Badge"),
      "src/parts/Badge.stories.tsx": "import { Badge } from './Badge';\nexport default {};\n",
    };
    const names = (plan: any) => plan.items.map((item: any) => item.name);

    // With no git history to read, the code alone ranks.
    world.project(app);
    const unversioned = await printedPlan();
    expect(names(unversioned)[0]).toBe("Settings");
    expect(unversioned.shallow).toBe(false);

    const root = world.project(app, { git: true });
    const profile = path.join(root, "app/Profile.tsx");
    const commit = (message: string, text: string) => {
      fs.writeFileSync(profile, text);
      execFileSync("git", ["commit", "--quiet", "--all", "--message", message], {
        cwd: root,
        stdio: "pipe",
      });
    };
    const original = component("Profile");
    for (const change of ["header", "footer"]) {
      commit(`add the ${change}`, `${original}// one\n// two\n// three\n`);
      commit(`Revert "add the ${change}"`, original);
    }
    const run = await world.run(() => suggest({}));

    expect(run.output).toMatch(/\n 1 scene +Profile +.*reverted twice/);
    expect(run.output).toContain("Skipped 1 wrapper. 1 already tested.");
    expect(run.output).not.toContain("shallow");

    const clone = path.join(path.dirname(root), "shallow-clone");
    execFileSync("git", ["clone", "--quiet", "--depth", "1", pathToFileURL(root).href, clone], {
      stdio: "pipe",
    });
    process.chdir(clone);
    const cut = await world.run(() => suggest({}));

    expect(cut.output).toContain("history may be cut: shallow clone");
  });

  it("a screen's queries are read from its own and generated hooks", async () => {
    const screen = (body: string, imports: string) =>
      `import React from 'react';\n${imports}\nexport default function Feed() {\n${body}\n}\n`;
    const rows: [string, ProjectFiles, string | undefined][] = [
      [
        "through its own hooks",
        {
          "src/screens/Feed.tsx": screen(
            "  const { items } = useFeed();\n  return <div>{items.length}</div>;",
            "import { useFeed } from '../hooks/useFeed';",
          ),
          "src/hooks/useFeed.ts": `import { gql, useQuery } from '@apollo/client';
import { useLikeProfile } from './useLikeProfile';
const FEED = gql\`query FeedProfiles($first: Int) { profiles(first: $first) { id } }\`;
export function useFeed() {
  const like = useLikeProfile();
  const { data } = useQuery(FEED);
  return { items: data?.profiles ?? [], like };
}
`,
          "src/hooks/useLikeProfile.ts": `import { gql, useMutation } from '@apollo/client';
import { BLOCK_PROFILE } from '../graphql/operations';
export const useLikeProfile = () => useMutation(gql\`mutation LikeProfile { like { id } }\`);
export const useBlock = () => useMutation(BLOCK_PROFILE);
`,
          "src/graphql/operations.ts": `import { gql } from '@apollo/client';
export const BLOCK_PROFILE = gql\`mutation BlockProfile { block { id } }\`;
export const UNUSED = gql\`query NotRunHere { unused }\`;
`,
        },
        "FeedProfiles, LikeProfile, BlockProfile",
      ],
      [
        "through generated hooks and documents",
        {
          "src/screens/Feed.tsx": screen(
            `  const { data } = useFeedProfilesQuery();
  const [like] = useLikeProfileMutation();
  const viewer = useQuery(ViewerDocument);
  return <div>{data?.profiles.length}</div>;`,
            `import { useQuery } from '@apollo/client';
import { useFeedProfilesQuery, useLikeProfileMutation, ViewerDocument } from '../generated/graphql';`,
          ),
          "src/generated/graphql.ts": `import { gql } from '@apollo/client';
export const FeedProfilesDocument = gql\`query FeedProfiles { profiles { id } }\`;
export const ViewerDocument = gql\`query Viewer { viewer { id } }\`;
export const OtherScreenDocument = gql\`query OtherScreen { other }\`;
export function useFeedProfilesQuery() {}
export function useLikeProfileMutation() {}
`,
        },
        "FeedProfiles, LikeProfile, Viewer",
      ],
      [
        "with no query",
        {
          "src/screens/Feed.tsx": screen(
            "  const count = useCounter();\n  return <div>{count}</div>;",
            "import { useCounter } from '../hooks/useCounter';",
          ),
          "src/hooks/useCounter.ts":
            "import { useState } from 'react';\nexport const useCounter = () => useState(0)[0];\n",
        },
        undefined,
      ],
    ];

    for (const [name, files, queries] of rows) {
      world.project(files);
      const run = await world.run(() => suggest({ facts: "src/screens/Feed.tsx" }));

      expect(run.output.match(/^queries +(.*)$/m)?.[1], name).toBe(queries);
      expect(run.output, name).toContain("Feed");
    }
  });

  it("the top list holds both kinds and drops scenes when scenes are off", async () => {
    // Eleven screens rank above the one part they share; two of them a route map requires lazily.
    const app: ProjectFiles = {
      "sherlo.config.json": { projectId: "tm000001/7" },
      "src/parts/Button.tsx": part("Button").replace(
        "{props.on0 ? <p /> : <i />}",
        "{props.label}",
      ),
      "src/screens/index.ts": "export { default as FeedScreen } from './Feed';\n",
      "src/navigation/routes.ts":
        "export const routes = {\n  Feed: () => require('../screens').FeedScreen,\n" +
        "  Inbox: { get: () => require('../screens/Inbox').default },\n};\n",
    };
    const screens = ["Feed", "Inbox", ...Array.from({ length: 9 }, (_, at) => `Screen${at}`)];
    for (const name of screens) {
      app[`src/screens/${name}.tsx`] = component(name, 3, ["Button"]);
    }
    world.project(app);
    world.savedLogins({ [world.service.url]: { token: "a-login", email: "anna@example.com" } });
    const suggested = async (scenes: boolean, ...flags: string[]) => {
      world.service.answer("listTeams", [
        { id: "tm000001", name: "Team", role: "owner", projectsCount: 1, featureFlags: { scenes } },
      ]);
      process.argv = ["node", "sherlo", "suggest", ...flags];
      return (await world.run(() => start())).output;
    };

    const top = await suggested(true);

    expect(top.match(/^ *\d+ scene /gm)).toHaveLength(9);
    expect(top).toMatch(/\n10 story +Button /);
    expect(top).toContain("More: npx sherlo suggest --all");

    const all = JSON.parse(await suggested(true, "--all", "--json"));
    expect(all.items).toHaveLength(12);
    for (const name of ["Feed", "Inbox"]) {
      const lazy = all.items.find((item: any) => item.name === name);

      expect(lazy, name).toMatchObject({ kind: "scene", source: "rule" });
      expect(lazy, name).not.toHaveProperty("unsure");
    }

    const off = await suggested(false, "--all");

    expect(off.match(/^ *\d+ story /gm)).toHaveLength(12);
    expect(off).not.toMatch(/scene/i);
  });
});
