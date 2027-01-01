/**
 * `sherlo suggest`: what to test next, ranked from the app's code and its git history.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { type ProjectFiles } from '../../../__tests__/outsideWorld/project';
import { forgetScenesFlag } from '../../../seams';
import start from '../../../start';
import { suggest } from '../..';

let world: OutsideWorld;
let argv: string[];

beforeEach(async () => {
  forgetScenesFlag();
  world = await openOutsideWorld();
  argv = process.argv;
});

afterEach(async () => {
  process.argv = argv;
  await world.close();
});

/** A component that draws one thing or another, once for each of `states`. */
function component(name: string, states = 1, uses: string[] = []): string {
  const imports = uses.map((used) => `import { ${used} } from '../parts/${used}';`).join('\n');
  const choices = Array.from({ length: states }, (_, at) => `{props.on${at} ? <p /> : <i />}`);
  return `import React from 'react';
${imports}
export default function ${name}(props) {
  return <div>${choices.join('')}${uses.map((used) => `<${used} />`).join('')}</div>;
}
`;
}

const part = (name: string) => component(name).replace('export default', 'export');

async function printedPlan(options: { all?: boolean } = {}) {
  const run = await world.run(() => suggest({ ...options, json: true }));
  return JSON.parse(run.output);
}

/** Changes the file and takes the change back, two times over, each in a commit of its own. */
function changeAndRevertTwice(root: string, file: string): void {
  const original = fs.readFileSync(path.join(root, file), 'utf8');
  const commit = (message: string, text: string) => {
    fs.writeFileSync(path.join(root, file), text);
    execFileSync('git', ['commit', '--quiet', '--all', '--message', message], {
      cwd: root,
      stdio: 'pipe',
    });
  };
  for (const change of ['header', 'footer']) {
    commit(`add the ${change}`, `${original}// one\n// two\n// three\n`);
    commit(`Revert "add the ${change}"`, original);
  }
}

describe('sherlo suggest', () => {
  it('files that change and get reverted rank first', async () => {
    const app: ProjectFiles = {
      'app/Profile.tsx': component('Profile'),
      'app/Settings.tsx': component('Settings', 4),
      'app/About.tsx': component('About'),
      'src/parts/Card.tsx':
        "import React from 'react';\nexport const Card = ({ children }) => <div>{children}</div>;\n",
      'src/parts/Badge.tsx': part('Badge'),
      'src/parts/Badge.stories.tsx': "import { Badge } from './Badge';\nexport default {};\n",
    };
    const names = (plan: any) => plan.items.map((item: any) => item.name);

    // With no git history to read, the code alone ranks.
    world.project(app);
    const unversioned = await printedPlan();
    expect(names(unversioned)[0]).toBe('Settings');
    expect(unversioned).toMatchObject({ shallow: false, historyRead: false });
    const noHistory = 'Could not read git history, so the order ignores it.';
    expect((await world.run(() => suggest({}))).output.split(noHistory)).toHaveLength(2);

    const root = world.project(app, { git: true });
    changeAndRevertTwice(root, 'app/Profile.tsx');
    const run = await world.run(() => suggest({}));

    expect(run.output).toMatch(/\n 1 scene +Profile +.*reverted twice/);
    expect(run.output).toContain('Left out: 1 wrapper, 1 part already shown.');
    expect(run.output).not.toContain('shallow');
    expect(run.output).not.toContain(noHistory);

    const clone = path.join(path.dirname(root), 'shallow-clone');
    execFileSync('git', ['clone', '--quiet', '--depth', '1', pathToFileURL(root).href, clone], {
      stdio: 'pipe',
    });
    process.chdir(clone);
    const cut = await world.run(() => suggest({}));

    expect(cut.output).toContain('history may be cut: shallow clone');
  });

  it("a screen's queries are read from its own and generated hooks", async () => {
    const screen = (body: string, imports: string) =>
      `import React from 'react';\n${imports}\nexport default function Feed() {\n${body}\n}\n`;
    const rows: [string, ProjectFiles, string | undefined][] = [
      [
        'through its own hooks',
        {
          'src/screens/Feed.tsx': screen(
            '  const { items } = useFeed();\n  return <div>{items.length}</div>;',
            "import { useFeed } from '../hooks/useFeed';"
          ),
          'src/hooks/useFeed.ts': `import { gql, useQuery } from '@apollo/client';
import { useLikeProfile } from './useLikeProfile';
const FEED = gql\`query FeedProfiles($first: Int) { profiles(first: $first) { id } }\`;
export function useFeed() {
  const like = useLikeProfile();
  const { data } = useQuery(FEED);
  return { items: data?.profiles ?? [], like };
}
`,
          'src/hooks/useLikeProfile.ts': `import { gql, useMutation } from '@apollo/client';
import { BLOCK_PROFILE } from '../graphql/operations';
export const useLikeProfile = () => useMutation(gql\`mutation LikeProfile { like { id } }\`);
export const useBlock = () => useMutation(BLOCK_PROFILE);
`,
          'src/graphql/operations.ts': `import { gql } from '@apollo/client';
export const BLOCK_PROFILE = gql\`mutation BlockProfile { block { id } }\`;
export const UNUSED = gql\`query NotRunHere { unused }\`;
`,
        },
        'FeedProfiles, LikeProfile, BlockProfile',
      ],
      [
        'through generated hooks and documents',
        {
          'src/screens/Feed.tsx': screen(
            `  const { data } = useFeedProfilesQuery();
  const [like] = useLikeProfileMutation();
  const viewer = useQuery(ViewerDocument);
  return <div>{data?.profiles.length}</div>;`,
            `import { useQuery } from '@apollo/client';
import { useFeedProfilesQuery, useLikeProfileMutation, ViewerDocument } from '../generated/graphql';`
          ),
          'src/generated/graphql.ts': `import { gql } from '@apollo/client';
export const FeedProfilesDocument = gql\`query FeedProfiles { profiles { id } }\`;
export const ViewerDocument = gql\`query Viewer { viewer { id } }\`;
export const OtherScreenDocument = gql\`query OtherScreen { other }\`;
export function useFeedProfilesQuery() {}
export function useLikeProfileMutation() {}
`,
        },
        'FeedProfiles, LikeProfile, Viewer',
      ],
      [
        'with no query',
        {
          'src/screens/Feed.tsx': screen(
            '  const count = useCounter();\n  return <div>{count}</div>;',
            "import { useCounter } from '../hooks/useCounter';"
          ),
          'src/hooks/useCounter.ts':
            "import { useState } from 'react';\nexport const useCounter = () => useState(0)[0];\n",
        },
        undefined,
      ],
    ];

    for (const [name, files, queries] of rows) {
      world.project(files);
      const run = await world.run(() => suggest({ facts: 'src/screens/Feed.tsx' }));

      expect(run.output.match(/^queries +(.*)$/m)?.[1], name).toBe(queries);
      expect(run.output, name).toContain('Feed');
    }
  });

  it('the top list holds both kinds and drops scenes when scenes are off', async () => {
    // Eleven screens rank above the one part they share; two of them a route map requires lazily.
    const app: ProjectFiles = {
      'sherlo.config.json': { projectId: 'tm000001/7' },
      'src/parts/Button.tsx': part('Button').replace(
        '{props.on0 ? <p /> : <i />}',
        '{props.label}'
      ),
      'src/screens/index.ts': "export { default as FeedScreen } from './Feed';\n",
      'src/navigation/routes.ts':
        "export const routes = {\n  Feed: () => require('../screens').FeedScreen,\n" +
        "  Inbox: { get: () => require('../screens/Inbox').default },\n};\n",
    };
    const screens = ['Feed', 'Inbox', ...Array.from({ length: 9 }, (_, at) => `Screen${at}`)];
    for (const name of screens) {
      app[`src/screens/${name}.tsx`] = component(name, 3, ['Button']);
    }
    world.project(app);
    world.savedLogins({ [world.service.url]: { token: 'a-login', email: 'anna@example.com' } });
    const suggested = async (scenes: boolean, ...flags: string[]) => {
      world.service.answer('listTeams', [
        { id: 'tm000001', name: 'Team', role: 'owner', projectsCount: 1, featureFlags: { scenes } },
      ]);
      process.argv = ['node', 'sherlo', 'suggest', ...flags];
      return (await world.run(() => start())).output;
    };

    const top = await suggested(true);

    expect(top).toContain('Test next');
    expect(top.match(/^ *\d+ scene /gm)).toHaveLength(9);
    expect(top).toMatch(/\n10 story +Button /);
    expect(top).toContain('And 2 more: npx sherlo suggest --all');

    const all = JSON.parse(await suggested(true, '--all', '--json'));
    expect(all.items).toHaveLength(12);
    for (const name of ['Feed', 'Inbox']) {
      const lazy = all.items.find((item: any) => item.name === name);

      expect(lazy, name).toMatchObject({ kind: 'scene', source: 'rule' });
      expect(lazy, name).not.toHaveProperty('unsure');
    }

    const off = await suggested(false, '--all');

    expect(off.match(/^ *\d+ story /gm)).toHaveLength(12);
    expect(off).not.toMatch(/scene/i);
    expect(await suggested(false, '--facts', 'src/screens/Feed.tsx')).not.toMatch(/scene/i);
  });

  const scenesFile = (scenes: string, top = '') =>
    `import { scenes } from '@sherlo/scenes';\n${top}\nexport default scenes({ scenes: {\n${scenes}\n} });\n`;
  const order: ProjectFiles = {
    'package.json': { workspaces: ['packages/*'], dependencies: { '@shop/ui': '*' } },
    'packages/ui/package.json': JSON.stringify({ name: '@shop/ui', main: 'src/index.ts' }),
    'packages/ui/src/index.ts': "export { ConfirmSheet } from './ConfirmSheet';\n",
    'packages/ui/src/ConfirmSheet.tsx': `import React from 'react';
export const ConfirmSheet = ({ size }) => <Modal>{size === 'big' ? <p /> : <i />}</Modal>;
`,
    'app/order/[id].tsx': `import React, { useState } from 'react';
import { Alert } from 'react-native';
import { ConfirmSheet } from '@shop/ui';
type Status = 'paid' | 'refunded';
export default function Order({ status }: { status: Status }) {
  const [tab, setTab] = useState('items');
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  return (
    <View>
      <Button title="History" onPress={() => setTab('history')} />
      <Button title="Print" />
      <Button title="Cancel" onPress={() => Alert.alert('Cancel this order?')} />
      <HelpDialog isOpen={isHelpOpen} onClose={() => setIsHelpOpen(true)} />
      <ConfirmSheet size="big" />
      {status === 'refunded' && <Text>Refunded</Text>}
</View>
  );
}
`,
  };

  it('the facts of a screen name what can change how it looks, also from a workspace package', async () => {
    const root = world.project(order);
    const ask = async (options: object) =>
      (await world.run(() => suggest({ facts: 'app/order/[id].tsx', ...options }))).output;
    const facts = JSON.parse(await ask({ json: true }));

    expect(facts.linkParams).toEqual(['id']);
    // The `Modal` the sheet draws itself in opens with the sheet.
    expect(facts.opens.map(({ name, line }: any) => [name, line])).toEqual([
      ['Alert.alert', 12],
      ['HelpDialog', 13],
      ['ConfirmSheet', 14],
    ]);
    expect(facts.switches).toEqual([
      expect.objectContaining({ name: 'tab', default: "'items'", others: ["'history'"] }),
      expect.objectContaining({ name: 'isHelpOpen', default: 'false', others: ['true'] }),
    ]);
    expect(facts.values).toEqual([
      expect.objectContaining({ name: 'status', values: ['refunded'], line: 15 }),
      expect.objectContaining({
        name: 'size',
        values: ['big'],
        file: 'packages/ui/src/ConfirmSheet.tsx',
      }),
    ]);
    expect(facts.controls.filter((control: any) => control.hasNoHandler)).toEqual([
      expect.objectContaining({ name: 'Button', label: 'Print', line: 11 }),
    ]);

    const many = Array.from({ length: 8 }, (_, at) => `<Dialog isOpen={props.on${at}} />`);
    fs.writeFileSync(
      path.join(root, 'app/order/[id].tsx'),
      `export default function Order(props) {\n  return <View>${many.join('\n')}</View>;\n}\n`
    );

    const cut = await ask({});
    expect(cut).toContain('and 2 more: npx sherlo suggest --facts app/order/[id].tsx --all');
    expect(cut).not.toContain('props.on7');
    const all = await ask({ all: true });
    expect(all).toContain('props.on7');
    expect(all).not.toContain(' more: ');
  });

  it('a screen with scenes stays listed with what they leave out', async () => {
    world.project({
      ...order,
      '.sherlo/scenes/data/order.ts':
        "export const order = { id: 'a', note: null, status: 'paid', refunds: [], lines: [], sentAt: null };\n" +
        "order.lines.push({ id: 'b' });\norder.sentAt = '2026-01-01';\n",
      'storybook-static/app/Built.tsx': component('Built'),
      '.sherlo/scenes/Order.scenes.ts': scenesFile(
        // `refunded` is written, but not as a status.
        "  Paid: { open: '/order/7', given: [order, { label: 'refunded' }] },\n  Lost: { open: '/nowhere' },",
        "import { order } from './data/order';"
      ),
      '.sherlo/scenes/coverage.md': [
        '| Look | Scene |',
        '| --- | --- |',
        '| paid | `order--paid` |',
        '| gone | `order--gone` |',
        '| refunded |  |',
        '| sent | no--good reason |',
      ].join('\n'),
    });
    const plan = await printedPlan();

    expect(plan.items[0]).toMatchObject({ name: 'order/[id]', scenes: 1, valuesNeverGiven: 1 });
    expect(plan.items[0].reason).toMatch(
      /^has 1 scene, \d things may open \(\d in no scene by name\), 1 value never given by field name$/
    );
    expect(plan.items.map(({ file }: any) => file).join()).not.toContain('storybook-static');
    expect(plan.emptyFields.map(({ field }: any) => field)).toEqual(['note', 'refunds']);
    expect(plan.scenesOfNoScreen).toEqual(['order--lost']);
    expect(plan.listProblems).toEqual([
      { line: 4, what: 'there is no scene order--gone' },
      { line: 5, what: 'the last column is empty: refunded' },
      { what: 'order--lost is not in the list (.sherlo/scenes/Order.scenes.ts)' },
    ]);

    const facts = await world.run(() => suggest({ facts: 'app/order/[id].tsx' }));
    expect(facts.output).toMatch(/^scenes +order--paid$/m);
    expect(facts.output).toContain('status: refunded; never given by field name: refunded');
    expect(facts.output).toContain('none of its scenes has `play`');
  });

  it('what switches, opens and comes from a store is listed as the code writes it', async () => {
    world.project({
      'src/parts/RemoveDialog.tsx': `import React from 'react';
export const RemoveDialog = ({ isOpen }) => <Modal visible={Boolean(isOpen)}><p /></Modal>;
`,
      'src/screens/Setup.tsx': `import React, { useState } from 'react';
import { RemoveDialog } from '../parts/RemoveDialog';
type SetupTab = 'agent' | 'manual';
export default function Setup({ initial }) {
  const [tab, setTab] = useState<SetupTab>('agent');
  const [step, setStep] = useState(initial);
  const items = useSelector((state) => state.cart.items);
  const change = (next) => { setTab(next); setStep(next); };
  return (
    <View onPress={change}>
      <Tooltip title="Help" />
      <RemoveDialog isOpen={tab === 'manual'} />
      <RemoveDialog isOpen={tab === 'manual'} />
      {items.length > 0 && <Row />}
    </View>
  );
}
function Row() {
  const [tab, setTab] = useState(0);
  return <Text onPress={() => setTab(2)}>{tab}</Text>;
}
`,
    });
    const { output } = await world.run(() => suggest({ facts: 'src/screens/Setup.tsx' }));

    expect(output).toMatch(/^opens +2 that may open$/m);
    expect(output).toContain("  tab: 'agent' | 'manual'  src/screens/Setup.tsx:5");
    expect(output).toContain('  tab: 0 | 2  src/screens/Setup.tsx:19');
    expect(output).toContain('  step: initial | set to a value not written here  ');
    expect(output).toMatch(/^store +1, by name, check them\n {2}useSelector: cart\.items {2}/m);
  });

  it('a value a scene gives through an enum is given, and an unknown one is never called missing', async () => {
    const neverGivenWith = async (item: string) => {
      world.project({
        'src/kinds.ts': `export enum Kind { New, Sold }
export enum Stage { Open = 'open', Closed = 'closed' }
`,
        'app/Item.tsx': `import React from 'react';
import { Kind, Stage } from '../src/kinds';
export default function Item({ item }) {
  return <div>{item.kind === Kind.Sold && <p />}{item.stage === Stage.Closed && <i />}</div>;
}
`,
        '.sherlo/scenes/Item.scenes.ts': scenesFile(
          `  One: { open: '/Item', given: [${item}] },`,
          "import { Kind, Stage } from '../../src/kinds';"
        ),
      });
      const run = await world.run(() => suggest({ facts: 'app/Item.tsx', json: true }));
      return JSON.parse(run.output).values.map(({ neverGiven }: any) => neverGiven);
    };

    expect(await neverGivenWith('{ kind: Kind.New, stage: Stage.Closed }')).toEqual([
      ['Kind.Sold'],
      [],
    ]);
    expect(await neverGivenWith("{ kind: 1, stage: 'open' }")).toEqual([[], ['Stage.Closed']]);
    expect(await neverGivenWith('{ kind: pick(), stage: Stage.Open }')).toEqual([
      [],
      ['Stage.Closed'],
    ]);
  });

  /** The same screen in an app that sits beside its package. */
  const monorepo: ProjectFiles = {
    'package.json': { workspaces: ['apps/*', 'packages/*'] },
    'apps/shop/package.json': JSON.stringify({ name: 'shop', dependencies: { '@shop/ui': '*' } }),
    'apps/shop/app/order/[id].tsx': order['app/order/[id].tsx'],
    'packages/ui/package.json': order['packages/ui/package.json'],
    'packages/ui/src/index.ts': order['packages/ui/src/index.ts'],
    'packages/ui/src/ConfirmSheet.tsx': order['packages/ui/src/ConfirmSheet.tsx'],
  };

  it('a screen counts the history of its package files, when its repository holds them', async () => {
    const root = world.project(monorepo, { git: true });
    changeAndRevertTwice(root, 'packages/ui/src/ConfirmSheet.tsx');
    process.chdir(path.join(root, 'apps/shop'));
    const plan = await printedPlan();

    const screen = plan.items.find((item: any) => item.file === 'app/order/[id].tsx');
    expect(screen.reason).toContain('reverted twice');

    // The app is a repository of its own, and its package is outside it.
    const app = path.join(world.project(monorepo), 'apps/shop');
    const git = (...args: string[]) => execFileSync('git', args, { cwd: app, stdio: 'pipe' });
    git('init', '--quiet');
    git('add', '--all');
    const author = ['-c', 'user.name=Anna', '-c', 'user.email=anna@example.com'];
    git(...author, 'commit', '--quiet', '--message', 'first commit');
    process.chdir(app);

    expect(await printedPlan()).toMatchObject({ historyRead: true });
  });

  it('an app in a folder named outside ASCII keeps its history', async () => {
    const app = Object.fromEntries(
      Object.entries(monorepo).map(([file, text]) => [file.replace('apps/shop', 'apps/店'), text])
    );
    const root = world.project(app, { git: true });
    changeAndRevertTwice(root, 'apps/店/app/order/[id].tsx');
    process.chdir(path.join(root, 'apps/店'));
    const plan = await printedPlan();

    const screen = plan.items.find((item: any) => item.file === 'app/order/[id].tsx');
    expect(screen.reason).toContain('reverted twice');
  });

  it('an app beside its packages reads what it imports from them, not their scenes', async () => {
    const root = world.project({
      ...monorepo,
      'packages/ui/src/NotUsed.tsx': part('NotUsed'),
      'packages/ui/.sherlo/scenes/Ui.scenes.ts': scenesFile("  Alone: { open: '/ui' },"),
    });
    process.chdir(path.join(root, 'apps/shop'));
    const plan = await printedPlan();

    const files = plan.items.map((item: any) => item.file);
    expect(files).toContain('app/order/[id].tsx');
    expect(files.join()).not.toContain('NotUsed');
    expect(plan.scenesOfNoScreen).toEqual([]);
    const facts = await world.run(() => suggest({ facts: 'app/order/[id].tsx' }));
    expect(facts.output).toContain('../../packages/ui/src/ConfirmSheet.tsx:2');
  });

  it('what `_app` draws around every page is shown by the scene of any page', async () => {
    const itemsWith = async (open: string) => {
      forgetScenesFlag();
      world.project({
        'sherlo.config.json': { projectId: 'k3j9x2ab/1' },
        'package.json': { dependencies: { '@sherlo/web': '*', next: '*' } },
        'src/parts/Sidebar.tsx': part('Sidebar'),
        'src/pages/_app.tsx': component('App', 1, ['Sidebar']),
        'src/pages/index.tsx': component('Home'),
        '.sherlo/scenes/Home.scenes.ts': scenesFile(`  Full: { open: '${open}' },`),
      });
      world.savedLogins({ [world.service.url]: { token: 'token', email: 'team@sherlo.io' } });
      world.service.answer('listTeams', [
        { id: 'k3j9x2ab', featureFlags: { scenes: true, webApps: true } },
      ]);
      process.argv = ['node', 'sherlo', 'suggest', '--json'];
      const { items } = JSON.parse((await world.run(() => start())).output);
      return items.map(({ file }: any) => file);
    };

    expect(await itemsWith('/nowhere')).toContain('src/parts/Sidebar.tsx');
    expect(await itemsWith('/')).not.toContain('src/parts/Sidebar.tsx');
  });

  it('web routes are screens only for a team with web apps', async () => {
    const page = (name: string) => component(name);
    const rows: [string, ProjectFiles, string[]][] = [
      [
        'Next pages',
        {
          'src/pages/_app.tsx': page('App'),
          'src/pages/index.tsx': page('Home'),
          'src/pages/build/[id].tsx': page('Build'),
        },
        ['/build/[id]', '/'],
      ],
      [
        'Next app folder',
        {
          'app/layout.tsx': page('Layout'),
          'app/(shop)/cart/page.tsx': page('Cart'),
        },
        ['/cart'],
      ],
      [
        'React Router',
        {
          'src/Cart.tsx': page('Cart'),
          'src/main.tsx': `import { Route, Routes } from 'react-router-dom';
import Cart from './Cart';
export const Main = () => <Routes><Route path="/cart" element={<Cart />} /></Routes>;
`,
        },
        ['/cart'],
      ],
    ];
    for (const [name, files, routes] of rows) {
      world.project({
        'sherlo.config.json': { projectId: 'k3j9x2ab/1' },
        'package.json': {
          dependencies: {
            '@sherlo/web': '*',
            [name === 'React Router' ? 'react-router-dom' : 'next']: '*',
          },
        },
        ...files,
      });
      world.savedLogins({ [world.service.url]: { token: 'token', email: 'team@sherlo.io' } });
      const namesWith = async (webApps: boolean) => {
        forgetScenesFlag();
        world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { webApps } }]);
        process.argv = ['node', 'sherlo', 'suggest', '--json'];
        const { items } = JSON.parse((await world.run(() => start())).output);
        return items.filter(({ name }: any) => name !== 'Main').map(({ name }: any) => name);
      };

      expect((await namesWith(true)).sort(), name).toEqual([...routes].sort());
      expect(await namesWith(false), name).not.toEqual(expect.arrayContaining(routes));
    }
  });
});
