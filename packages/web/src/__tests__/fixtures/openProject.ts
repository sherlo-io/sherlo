// A small project with a built site, made in a temporary folder: a page that signs in from
// storage and asks another host for two GraphQL answers.
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PAGE = `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body { font: 16px sans-serif; margin: 24px; color: #123 }
  main { display: grid; gap: 16px }
  @media (min-width: 800px) { main { grid-template-columns: 1fr 1fr } }
  section { border: 1px solid #bcd; border-radius: 8px; padding: 16px; background: #f5f8fb }
</style>
<h1>Signed out</h1><main></main><p></p>
<svg width="40" height="40">
  <path d="M20 4a16 16 0 0 1 16 16" stroke="#123" fill="none" stroke-width="4">
    <animateTransform attributeName="transform" type="rotate" from="0 20 20" to="360 20 20"
      dur="0.7s" repeatCount="indefinite"/>
  </path>
</svg>
<svg width="40" height="40">
  <circle cx="20" cy="20" r="4">
    <animate id="grow" attributeName="r" values="4;12" dur="0.4s" begin="0;shrink.end"/>
    <animate id="shrink" attributeName="r" values="12;4" dur="0.4s" begin="grow.end"/>
  </circle>
</svg>
<svg width="40" height="40"><svg width="40" height="40">
  <circle cx="20" cy="20" r="4">
    <animate attributeName="r" values="4;12;4" dur="0.7s" repeatCount="indefinite"/>
  </circle>
</svg></svg>
<svg width="0" height="0"><symbol id="spinner" viewBox="0 0 40 40">
  <circle cx="20" cy="20" r="4">
    <animate attributeName="r" values="4;12;4" dur="0.7s" repeatCount="indefinite"/>
  </circle>
</symbol></svg>
<svg width="40" height="40"><use href="#spinner"/></svg>
<div style="height: 9000px"></div>
<iframe loading="lazy" src="/frame.html"></iframe>
<script>
  const tokens = JSON.parse(localStorage.getItem('cognitoAuthTokens'));
  const ask = async (operationName) => {
    const response = await fetch('https://api.test/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tokens.idToken },
      body: JSON.stringify({ operationName, query: '' }),
    });
    return (await response.json()).data;
  };
  (async () => {
    if (!tokens) return;
    document.querySelector('h1').textContent = 'Signed in';
    const [build, team] = await Promise.all([ask('getBuild'), ask('getTeam')]);
    document.querySelector('main').innerHTML =
      '<section>' + build.title + '</section><section>' + team.name + '</section>';
    document.querySelector('p').textContent =
      new Date().toISOString() + ' ' + Math.random().toFixed(6);
    document.querySelector('main').dataset.testid = 'build-review';
  })();
</script>`;

const SCENES = `import { browserStorage, mockRequest, scenes } from '@sherlo/web/scenes';

const signedIn = browserStorage({ local: { cognitoAuthTokens: { idToken: 'fake' } } });
const answer = (operationName: string, data: object) =>
  mockRequest({ url: 'https://api.test/graphql', method: 'POST', operationName, json: { data } });
const getBuild = answer('getBuild', { title: 'Build 12: one change waiting' });
const getTeam = answer('getTeam', { name: 'Team Plum' });

export default scenes({
  scenes: {
    Waiting: {
      open: '/build?id=12',
      mocks: [signedIn, getTeam, getBuild],
      ready: { testID: 'build-review' },
      disableScrollCapture: true,
    },
    NoTeam: {
      open: '/build',
      mocks: [signedIn, getBuild],
      ready: { testID: 'build-review' },
    },
    OneFile: {
      open: { html: () => '<h1>Map</h1>' },
      ready: { text: 'Map' },
      figmaUrl: 'https://www.figma.com/design/abc?node-id=1-2',
    },
  },
});
`;

async function write(root: string, files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

/** The project's folder. It takes the built package, as an installed project does. */
export async function openProject(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'sherlo-open-'));
  await write(root, {
    'package.json': '{ "name": "open-project" }',
    'sherlo.config.json': '{ "web": { "site": "out" } }',
    'out/build.html': PAGE,
    'out/frame.html': '<!doctype html><p>Far below</p>',
    'out/app.js.map': '{}',
    'out/.env': 'A=1',
    'src/App.scenes.ts': SCENES,
  });
  await mkdir(join(root, 'node_modules/@sherlo'), { recursive: true });
  await symlink(
    fileURLToPath(new URL('../../..', import.meta.url)),
    join(root, 'node_modules/@sherlo/web')
  );
  return root;
}
