import { describe, expect, it } from 'vitest';
import { open, pageServer, project } from './liveProject.js';

describe.concurrent('the window of a scene held open', () => {
  it('plays a step that leads to the same address as a picture does', async () => {
    const page = `<a data-testid="link" href="/">Link</a>
<form method="post" action="/"><button data-testid="send">Send</button></form>
<button data-testid="again" onclick="sessionStorage.clear(); location.reload()">Again</button>
<script>
  localStorage.setItem('loads', Number(localStorage.getItem('loads') ?? 0) + 1);
  document.write('<p>loads ' + localStorage.getItem('loads') + '</p>');
  document.write('<p>came by ' + navigation.activation.navigationType + '</p>');
</script>`;
    const { url, asked } = await pageServer(page);
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: url } }),
      'App.scenes.ts': `import { mockRequest, scenes } from '@sherlo/web/scenes';
const until = (text) => ({ text, requestsIdle: false });
const headers = { 'content-type': 'text/html' };
const saved = mockRequest({ url: '/', method: 'POST' }, { headers, body: ${JSON.stringify(page)} });
export default scenes({
  scenes: {
    Sent: {
      open: '/',
      given: [saved],
      play: [{ tap: 'link' }, { ready: until('loads 2') }, { tap: 'send' }],
      ready: until('loads 3'),
    },
    // Unlike a picture's page, this one has its first storage back after a reload: "loads 1".
    Reloaded: { open: '/', play: [{ tap: 'again' }], ready: until('came by reload') },
  },
});
`,
    });
    const [sent, reloaded] = await Promise.all([
      open(cwd, 'app--sent'),
      open(cwd, 'app--reloaded'),
    ]);
    expect([sent.shown(), sent.said('problem')]).toEqual([1, []]);
    expect(asked.filter((each) => each !== 'GET')).toEqual([]);
    expect([reloaded.shown(), reloaded.said('problem')]).toEqual([1, []]);
  });

  it('only warns of a mock that was never used, which fails a picture', async () => {
    const { url } = await pageServer('<h1>Inbox</h1>');
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: url } }),
      '.sherlo/scenes/data/team.mocks.ts': `import { mockRequest } from '@sherlo/web/scenes';
export const noTeam = () => mockRequest({ url: '/team' }, { status: 404 });
`,
      '.sherlo/scenes/Inbox/Inbox.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
import { noTeam } from '../data/team.mocks';
export default scenes({
  scenes: { NoTeam: { open: '/', given: [noTeam()], ready: { text: 'Inbox' } } },
});
`,
    });
    const { of, said } = await open(cwd, 'inbox--no-team');
    expect(said('problem')).toEqual([]);
    expect(of('state').filter((each) => each.state === 'shown')).toEqual([
      expect.objectContaining({
        message: expect.stringContaining('Scene "Inbox/NoTeam": noTeam() was never used.'),
      }),
    ]);
  });

  it('tells the warnings of a scene also when it then fails', async () => {
    const page = '<button>Buy</button><button>Buy</button>';
    const cwd = await project({
      'App.scenes.ts': `import { scenes } from '@sherlo/web/scenes';
const ready = { text: 'Bought', timeoutMs: 200 };
const play = [{ tap: { text: 'Buy' } }];
export default scenes({ scenes: { Own: { open: { html: '${page}' }, play, ready } } });
`,
    });
    const { said } = await open(cwd, 'app--own');
    expect(said('problem')).toEqual([expect.stringMatching(/was not ready after 0\.2 s.*\n.*2 /)]);
  });
});
