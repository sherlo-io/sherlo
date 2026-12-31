// A tiny deck served by node:http. Inside a project the import is "@sherlo/web/scenes".
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { appendFileSync } from 'node:fs';
import { scenes, startServer } from '../../scenes.js';

const PAGE = `<!doctype html><meta charset="utf-8"><title>Deck</title>
<style>body { font: 24px sans-serif; margin: 40px }</style>
<h1 data-test-id="title">First slide</h1>
<input data-testid="name" placeholder="Your name">
<button onclick="document.querySelector('h1').textContent = 'Second slide'">Next</button>
<button data-testid="break" onclick="setTimeout(() => { throw new Error('boom') })">Break</button>
<button>Twin</button>
<button>Twin</button>
<textarea data-testid="note"></textarea>`;

const server = startServer({
  title: 'the deck is served',
  start: async (context) => {
    const started: Server = createServer((_, response) => {
      response.setHeader('content-type', 'text/html');
      response.end(PAGE);
    });
    await new Promise<void>((resolve) => started.listen(0, '127.0.0.1', resolve));
    context.server = started;
    return { address: `http://127.0.0.1:${(started.address() as AddressInfo).port}` };
  },
  stop: ({ server: started }) => {
    started.closeAllConnections();
    started.close();
  },
});

/** Writes its name down when it stops, so a test can read the order. */
const noted = (title: string) =>
  startServer({
    title,
    start: () => {},
    stop: () => {
      if (process.env.STOPS_FILE) appendFileSync(process.env.STOPS_FILE, `${title}\n`);
    },
  });

export default scenes({
  scenes: {
    SecondSlide: {
      given: server,
      play: [{ type: { testID: 'name', text: 'Plum' } }, { tap: { text: 'Next' } }],
      ready: { text: 'Second slide' },
    },
    TypedNote: {
      given: server,
      play: [{ type: { testID: 'note', text: 'my "iban":\n1234 ' } }],
      ready: { requestsIdle: true },
    },
    TwoTwins: {
      given: server,
      play: [{ tap: { text: 'Twin' } }],
      ready: { text: 'First slide' },
    },
    FailedStep: {
      given: [noted('first'), server, noted('last')],
      play: [{ ready: { text: 'Third slide', timeoutMs: 300, requestsIdle: false } }],
      ready: { text: 'First slide' },
    },
    NeverThere: {
      given: server,
      ready: { text: 'Third slide', timeoutMs: 300, requestsIdle: false },
    },
    Broken: {
      given: server,
      play: [{ tap: 'break' }],
      ready: { requestsIdle: true },
    },
    NoServer: {
      given: [
        noted('first'),
        startServer({
          title: 'the server fails',
          start: () => {
            throw new Error('port taken');
          },
        }),
      ],
      ready: 'deck',
    },
  },
});
