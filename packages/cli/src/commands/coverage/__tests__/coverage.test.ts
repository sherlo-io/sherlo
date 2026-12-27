/**
 * `sherlo coverage`: the components no story file imports, and with `--props` the prop values no
 * story file sets, read from the app's own source files and TypeScript.
 */
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { type ProjectFiles } from '../../../__tests__/outsideWorld/project';
import start from '../../../start';

let world: OutsideWorld;
let argv: string[];

beforeEach(async () => {
  argv = process.argv;
  world = await openOutsideWorld();
});

afterEach(async () => {
  process.argv = argv;
  await world.close();
});

function sherlo(...args: string[]) {
  process.argv = ['node', 'sherlo', ...args];
  return world.run(() => start());
}

/** What `--json` prints. */
async function findings(...flags: string[]) {
  const { exitCode, output } = await sherlo('coverage', '--json', ...flags);
  expect(exitCode, output).toBe(0);
  return JSON.parse(output.slice(output.indexOf('{')));
}

const component = (name: string) => `export function ${name}() {\n  return <View />;\n}\n`;

/** A shop: a barrel, a wrapped component, a hook, an excluded story and screens with many imports. */
const SHOP: ProjectFiles = {
  'tsconfig.json': `{
  // the shop's own tsconfig
  "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"], }, },
}`,
  'src/components/base/Button.tsx': component('Button'),
  'src/components/base/Badge.tsx': component('Badge'),
  'src/components/base/Price.tsx':
    "import { memo } from 'react';\nexport const Price = memo(() => <Text />);\n",
  'src/components/base/Search.tsx': 'export default function Search() { return <View />; }',
  'src/components/base/Cart.tsx': component('Cart'),
  'src/components/base/index.ts':
    "export * from './Button';\nexport { default as Search } from './Search';\n",
  'src/hooks/useCart.ts': 'export function useCart() { return 1; }',
  'src/utils/format.ts': 'export const format = () => <b />;',
  'src/Broken.tsx': 'export const Broken = (( => <View />;',
  'src/screens/Home.tsx': [
    "import { Button } from '@/components/base';",
    "import { Badge } from '../components/base/Badge';",
    "import { Price } from '../components/base/Price';",
    "import { Search } from '../components/base';",
    'export const Home = () => <View />;',
  ].join('\n'),
  'src/screens/Details.tsx':
    "import { Badge } from '../components/base/Badge';\nimport { Price } from '../components/base/Price';\nexport const Details = () => <View />;",
  'src/screens/Checkout.tsx':
    "import { Price } from '../components/base/Price';\nexport const Checkout = () => <View />;",
  'src/components/base/Button.stories.tsx':
    "import { Button } from './Button';\nexport default { component: Button };\nexport const Basic = {};",
  'src/components/base/Search.stories.tsx': [
    "import { Search } from './index';",
    'const meta = { component: Search, parameters: { sherlo: { exclude: true } } };',
    'export default meta;',
    'export const Basic = {};',
  ].join('\n'),
  'src/screens/Home.stories.tsx':
    "import { Home } from './Home';\nexport default { component: Home };\nexport const Basic = {};",
};

describe('sherlo coverage', () => {
  it('ranks the components no story imports by how many files import them', async () => {
    world.project(SHOP);

    const { components, gaps } = await findings();

    // Hooks, utils and the file that does not parse are not components.
    expect(components).toBe(8);
    expect(gaps).toEqual([
      { name: 'Price', file: 'src/components/base/Price.tsx', importedBy: 3 },
      { name: 'Badge', file: 'src/components/base/Badge.tsx', importedBy: 2 },
      { name: 'Search', file: 'src/components/base/Search.tsx', importedBy: 1, excluded: true },
      { name: 'Cart', file: 'src/components/base/Cart.tsx', importedBy: 0 },
      { name: 'Checkout', file: 'src/screens/Checkout.tsx', importedBy: 0 },
      { name: 'Details', file: 'src/screens/Details.tsx', importedBy: 0 },
    ]);
  });

  it('counts a story that imports a component through a barrel', async () => {
    world.project({
      ...SHOP,
      'src/components/base/Cart.stories.tsx':
        "import { Cart } from '@/components/base/cart-barrel';\nexport default { component: Cart };\nexport const Basic = {};",
      'src/components/base/cart-barrel/index.ts': "export { Cart } from '../Cart';",
    });

    const names = (await findings()).gaps.map((gap: { name: string }) => gap.name);

    expect(names).not.toContain('Cart');
    expect(names).toContain('Price');
  });

  it('marks a component as excluded when every story of its file is excluded', async () => {
    world.project({
      'Tag.tsx': component('Tag'),
      'Tag.stories.tsx': [
        "import { Tag } from './Tag';",
        'export default { component: Tag };',
        'export const A = { parameters: { sherlo: { exclude: true } } };',
        'export const B = { parameters: { sherlo: { exclude: true } } };',
      ].join('\n'),
    });

    const { gaps } = await findings();

    expect(gaps).toEqual([{ name: 'Tag', file: 'Tag.tsx', importedBy: 0, excluded: true }]);
  });
});

const COLORS = Array.from({ length: 12 }, (_, index) => `'c${index}'`).join(' | ');

const COMPILER_OPTIONS =
  '"compilerOptions": { "jsx": "preserve", "strict": true, "lib": ["es5"], "types": [] }';

/** A small app with typed props. */
const TYPED_APP: ProjectFiles = {
  'tsconfig.json': `{ ${COMPILER_OPTIONS} }`,
  'node_modules/react-native/index.d.ts':
    'export type ViewProps = { testID?: string; accessible?: boolean };',
  'src/Avatar.tsx': [
    "import type { ViewProps } from 'react-native';",
    "type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl';",
    'export type AvatarProps = ViewProps & { size?: Size; isRound?: boolean; label: string };',
    'export function Avatar(props: AvatarProps) { return null; }',
  ].join('\n'),
  'src/index.ts': "export * from './Avatar';",
  'src/Badge.tsx':
    "export const Badge = (props: { tone: 'info' | 'warn' | 'error'; isDot?: boolean }) => null;",
  'src/helpers.tsx':
    'import { Badge } from \'./Badge\';\nexport const WarnBadge = () => <Badge tone="warn" />;',
  'src/Text.tsx': `export default function Text(props: { color?: ${COLORS}; weight?: 'light' | 'regular' | 'medium' | 'bold' }) { return null; }`,
  'src/Tag.tsx': "export function Tag(props: { kind: 'a' | 'b' }) { return null; }",
  'src/Avatar.stories.tsx': [
    "import { Avatar } from './index';",
    'const base = { size: "xl" };',
    'const size = "xs";',
    "const meta = { component: Avatar, args: { size: 'md' } } as const;",
    'export default meta;',
    "export const Large = { args: { size: 'lg', isRound: true, testID: 'avatar' } };",
    'export const Spread = { args: { ...base, size } };',
  ].join('\n'),
  'src/Badge.stories.tsx': [
    "import { Badge } from './Badge';",
    "import { WarnBadge } from './helpers';",
    'export default { component: Badge };',
    'function Row() { return <Badge tone="info" isDot />; }',
    "export const Basic = { render: () => <><Row /><Badge tone={'error'} /><WarnBadge /></> };",
    'export const Hidden = {',
    '  parameters: { sherlo: { exclude: true } },',
    '  args: { isDot: false },',
    '  render: () => <Badge tone="warn" />,',
    '};',
  ].join('\n'),
  'src/TextHidden.stories.tsx': [
    "import Text from './Text';",
    "export default { component: Text, args: { weight: 'bold' }, parameters: { sherlo: { exclude: true } } };",
    'export const Bold = {};',
  ].join('\n'),
  'src/Text.stories.tsx': [
    '// Napisy - zażółć gęślą jaźń: text before the meta that is not ASCII.',
    "import Text from './Text';",
    "export default { component: Text, args: { weight: 'light', color: 'c0' } };",
    "export const Regular = { args: { weight: 'regular' } };",
    "export const Medium = { args: { weight: 'medium', color: 'c3' } };",
  ].join('\n'),
  'src/Tag.stories.tsx':
    "import { Tag } from './Tag';\nexport default { component: Tag, args: { kind: 'a' } };\nexport const B = { args: { kind: 'b' } };",
  'src/Made.stories.tsx':
    "import { Tag } from './Tag';\nimport { makeMeta } from './meta';\nexport default makeMeta(Tag);",
  'src/Broken.stories.tsx': 'export default { component: (( };',
};

/**
 * The unset values: what `--props` finds in TYPED_APP. A spread, a variable, another file's helper
 * and an excluded story set nothing; props from node_modules or of an open type are left out.
 * Missing values keep the order the app's type declares them in.
 */
const UNSET = [
  {
    name: 'Avatar',
    file: 'src/Avatar.tsx',
    props: [
      { prop: 'size', allowed: 6, set: 2, missing: ['"xs"', '"sm"', '"xl"', '"xxl"'] },
      { prop: 'isRound', allowed: 2, set: 1, missing: ['false'] },
    ],
  },
  {
    name: 'Badge',
    file: 'src/Badge.tsx',
    props: [
      { prop: 'tone', allowed: 3, set: 2, missing: ['"warn"'] },
      { prop: 'isDot', allowed: 2, set: 1, missing: ['false'] },
    ],
  },
  {
    name: 'Text',
    file: 'src/Text.tsx',
    props: [
      // More than 10 values are only counted.
      { prop: 'color', allowed: 12, set: 2 },
      { prop: 'weight', allowed: 4, set: 3, missing: ['"bold"'] },
    ],
  },
];

/** Stands the app in a project whose own `typescript` is this package of the repository. */
function typedProject(typescript: 'typescript' | 'typescript-5', files = TYPED_APP): void {
  const root = world.project(files);
  const installed = createRequire(__filename).resolve(`${typescript}/package.json`);
  fs.symlinkSync(path.dirname(installed), path.join(root, 'node_modules', 'typescript'), 'dir');
}

describe('sherlo coverage --props', () => {
  it.each([
    { version: 'TypeScript 7', typescript: 'typescript' as const },
    { version: 'a TypeScript older than 7', typescript: 'typescript-5' as const },
  ])('lists the prop values no story file sets, read with $version', async ({ typescript }) => {
    typedProject(typescript);

    const { props } = await findings('--props');

    expect(props.components).toEqual(UNSET);
  });

  it('reads the story files an older TypeScript finds left out of tsconfig.json', async () => {
    typedProject('typescript-5', {
      ...TYPED_APP,
      'tsconfig.json': `{ ${COMPILER_OPTIONS}, "exclude": ["**/*.stories.tsx"] }`,
    });

    const { props } = await findings('--props');

    expect(props.components).toEqual(UNSET);
  });

  it('prints a count for a prop of many values and the missing ones for a short prop', async () => {
    typedProject('typescript-5');

    const { output } = await sherlo('coverage', '--props');

    expect(output).toContain('    color   2 of 12 set\n');
    expect(output).toContain('    weight  3 of 4 set   missing "bold"');
  });

  it('refuses in an app that has no TypeScript', async () => {
    world.project(TYPED_APP);

    const { exitCode, output } = await sherlo('coverage', '--props');

    expect(exitCode).not.toBe(0);
    expect(output).toContain("`--props` needs the app's TypeScript");
  });
});
