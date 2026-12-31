/**
 * THE LOCAL SERVER SEAM - the small web server `sherlo open` shows the review page from.
 *
 *     live   - a server on this computer's own address (127.0.0.1), on a free port.
 *     posed  - the pose's `localServer`: the port it answers on, and whether a person watches.
 *              Nothing listens.
 *
 * It serves these and nothing else:
 *
 *     /                              the web app's own review page, from the folder the CLI ships
 *     /data/report.json              the report, built again on every read
 *     /data/pictures/<folder>.png    the picture a kept capture holds, by the name of its folder
 *     /data/pictures/<folder>.inspector.json    the elements of that picture, when they were read
 *     /live                          a WebSocket to the page, only of a site that has a live channel
 *
 * The live channel runs the project's own code on what it hears, so it takes only its own page: the
 * token of the address, and a Host and an Origin that are this server's. One page at a time.
 *
 * ONLY THIS COMPUTER CAN REACH IT. It listens on 127.0.0.1, so nobody else on the network reads
 * the pictures. A path that climbs out of the page folder or the captures folder is a 404.
 *
 * THE PAGE IS SHIPPED WITH THE CLI, at `local-page/` beside the bundle. A CLI built without it
 * (the page is built by another repository) has none: `pageFolder()` answers nothing and the
 * command says so instead of serving an empty site.
 */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { ENDED_ON_FILE, INSPECTOR_FILE, SCREEN_FILE } from './localCaptures';
import { liveWorkstation } from './workstation';

/** What a server shows: the page, the report it polls and the folder the pictures are kept in. */
export type Site = {
  pageFolder: string;
  /**
   * `.sherlo/captures/`: `/data/pictures/<folder>.png` is `<folder>/screen.png` in it,
   * `/data/pictures/<folder>.inspector.json` is `<folder>/screen.inspector.json`, and
   * `/data/pictures/<folder>.ended.png` is `<folder>/ended-on.png`, the frame a stopped scene ended on.
   */
  capturesFolder: string;
  /** The report as it is now; read again on every request. */
  report: () => unknown;
  live?: LiveChannel;
};

/** The server's end of `/live`, each message one JSON text frame. */
export type LiveChannel = {
  /** The page is given it in its address; without it nothing is heard. */
  token: string;
  /** A page connected: `send` reaches it until it leaves. */
  joined(send: (message: object) => void): void;
  heard(message: { type: string }): void;
  left(): void;
};

/**
 * A server that is up. `stopped` settles when it ends: Ctrl+C was pressed, or `stop()` ran.
 * `opened` settles once the page has opened: it read its report a second time. The page reads it
 * once as it opens and then every second, so the second read means the first was drawn. It also settles when no page opened in a minute.
 */
export type RunningServer = {
  address: string;
  stopped: Promise<void>;
  opened: Promise<void>;
  stop(): void;
};

/** How long `opened` waits for a page that never opens, so a run that waits on it still ends. */
const OPENED_LIMIT_MS = 60_000;

type LocalServer = {
  /** The folder the review page is shipped in, or nothing when this CLI was built without it. */
  pageFolder(): string | undefined;
  /** Whether a person watches the run in a terminal, who can press Ctrl+C to stop the server. */
  watched(): boolean;
  serve(site: Site): Promise<RunningServer>;
};

/** Why a second page is turned away; a close frame holds no more than 123 bytes. */
const PAGE_TAKEN =
  'This page is already open in another tab or window. Close that one, then reload.';

/** A page's message is one input of a person: a few bytes. */
const MOST_HEARD_BYTES = 64 * 1024;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const CAPTURE_ROUTE = /^\/data\/pictures\/([\w.-]+?)(\.ended\.png|\.inspector\.json|\.png)$/;

/** The file of a capture's folder that is served under each ending of the route. */
const CAPTURE_FILES: Record<string, string> = {
  '.png': SCREEN_FILE,
  '.inspector.json': INSPECTOR_FILE,
  '.ended.png': ENDED_ON_FILE,
};

/** This computer, on any port: a port forwarded from another machine has a number of its own. */
const OWN_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

/** The shipped answer. The page sits beside the bundle (`dist/local-page`). */
export const liveLocalServer: LocalServer = {
  pageFolder: () => {
    const folder = path.join(__dirname, 'local-page');
    return fs.existsSync(path.join(folder, 'index.html')) ? folder : undefined;
  },

  watched: () => liveWorkstation.somebodyIsAtTheKeyboard(),

  serve: (site) =>
    new Promise((resolve, reject) => {
      let reportReads = 0;
      let pageOpened = () => {};
      const opened = new Promise<void>((settled) => {
        pageOpened = settled;
      });
      // Unref'd, so the wait never holds open a process that has stopped serving.
      setTimeout(() => pageOpened(), OPENED_LIMIT_MS).unref();
      const server = http.createServer((request, response) => {
        // A site that points its own name at this computer must not read the pictures.
        if (!OWN_HOST.test(request.headers.host ?? '')) {
          send(response, 403, '.html', Buffer.from('Forbidden'));
          return;
        }
        if (decodeRoute(request.url ?? '/') === '/data/report.json') {
          reportReads += 1;
          if (reportReads === 2) pageOpened();
        }
        answer(site, request, response);
      });
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        if (address === null || typeof address === 'string') {
          reject(new Error('The local server has no address'));
          return;
        }

        const own = `http://127.0.0.1:${address.port}`;
        const hangUp = site.live && serveLive(server, site.live, own);

        let stop = () => {};
        const stopped = new Promise<void>((settled) => {
          stop = () => {
            process.off('SIGINT', stop);
            process.off('SIGTERM', stop);
            hangUp?.();
            server.close(() => settled());
            // A page that keeps polling holds the server open; Node 18.2 and later can drop it.
            (server as { closeAllConnections?: () => void }).closeAllConnections?.();
          };
        });
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
        // The address the server listens on, spelled as it is: `localhost` may mean `::1`.
        resolve({
          address: own,
          stopped,
          opened,
          stop: () => stop(),
        });
      });
    }),
};

/** Take the page's WebSocket at `/live`; the returned function drops it. */
function serveLive(server: http.Server, channel: LiveChannel, own: string): () => void {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MOST_HEARD_BYTES });
  let page: WebSocket | undefined;

  server.on('upgrade', (request, socket, head) => {
    const isOwnPage =
      request.url === `/live?token=${channel.token}` &&
      request.headers.host === new URL(own).host &&
      request.headers.origin === own;
    if (!isOwnPage) {
      socket.on('error', () => socket.destroy());
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }

    sockets.handleUpgrade(request, socket, head, (connected) => {
      const send = (message: object) => {
        if (connected.readyState === WebSocket.OPEN) connected.send(JSON.stringify(message));
      };
      connected.on('error', () => connected.terminate());
      if (page) {
        send({ type: 'state', state: 'problem', message: PAGE_TAKEN });
        connected.close(1008, PAGE_TAKEN);
        return;
      }

      page = connected;
      connected.on('message', (data) => {
        let message: { type: string };
        try {
          message = JSON.parse(String(data));
        } catch {
          return;
        }
        if (typeof message?.type === 'string') channel.heard(message);
      });
      connected.on('close', () => {
        page = undefined;
        channel.left();
      });
      channel.joined(send);
    });
  });

  return () => page?.terminate();
}

/** What one request gets: the report, a picture or its elements, or a file of the page. */
function answer(site: Site, request: http.IncomingMessage, response: http.ServerResponse): void {
  const requested = decodeRoute(request.url ?? '/');

  if (requested === '/data/report.json') {
    try {
      send(response, 200, '.json', Buffer.from(JSON.stringify(site.report())));
    } catch {
      // The report could not be built this time; the page polls again in a second.
      send(response, 503, '.html', Buffer.from('The report is not readable right now'));
    }
    return;
  }

  const kept = requested && CAPTURE_ROUTE.exec(requested);
  if (kept) {
    const [, folder, ending] = kept;
    sendFile(
      response,
      path.join(site.capturesFolder, folder, CAPTURE_FILES[ending]),
      site.capturesFolder
    );
    return;
  }

  if (requested === undefined) {
    send(response, 404, '.html', Buffer.from('Not found'));
    return;
  }
  sendFile(
    response,
    path.join(site.pageFolder, requested === '/' ? 'index.html' : requested),
    site.pageFolder
  );
}

/** The path of a request without its query, or nothing when it cannot be read as a path. */
function decodeRoute(url: string): string | undefined {
  try {
    return decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return undefined;
  }
}

/** Send a file, if it is inside `folder`; anything else is a 404. */
function sendFile(response: http.ServerResponse, file: string, folder: string): void {
  const inside = path.relative(folder, path.resolve(file));
  if (inside.startsWith('..') || path.isAbsolute(inside)) {
    send(response, 404, '.html', Buffer.from('Not found'));
    return;
  }

  try {
    send(response, 200, path.extname(file), fs.readFileSync(file));
  } catch {
    send(response, 404, '.html', Buffer.from('Not found'));
  }
}

function send(
  response: http.ServerResponse,
  status: number,
  extension: string,
  body: Buffer
): void {
  response.writeHead(status, {
    'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
    // The report and the pictures change under the page; it must always ask again.
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

let installed: LocalServer = liveLocalServer;

/** The local server in force. */
export function localServer(): LocalServer {
  return installed;
}

/** Install a server for the duration of one posed run; the returned function undoes it. */
export function installLocalServer(next: LocalServer): () => void {
  const previous = installed;
  installed = next;
  return () => {
    installed = previous;
  };
}

/* ========================================================================== */
/* The posed server                                                           */
/* ========================================================================== */

/** What the server did when the report was opened, as a pose states it. */
export type PosedLocalServer = {
  /** The port the server answered on; the address the command prints is `http://127.0.0.1:<port>`. */
  port: number;
  /**
   * Whether a person watches the run in a terminal and stops it with Ctrl+C. `false` is an agent's
   * shell, where the run ends once the page has opened. Absent is a person watching.
   */
  watched?: boolean;
};

/** An act the pose could not answer, and the reason - recorded the way an unscripted call is. */
type UnansweredLocalServer = { call: string; problem: string };

/**
 * The server a pose declares. Nothing listens; it answers at once and its `stopped` and `opened`
 * are already settled, so the command ends the way it does when the person presses Ctrl+C. A
 * command that reaches the server with no `localServer` in its pose is RECORDED as a refusal.
 */
export function posedLocalServer(
  posed: PosedLocalServer | undefined
): LocalServer & { refusals(): UnansweredLocalServer[] } {
  const refusals: UnansweredLocalServer[] = [];

  return {
    refusals: () => refusals,

    // A machine that only has the pose has the page it was built with.
    pageFolder: () => '<local-page>',

    watched: () => posed?.watched ?? true,

    serve: async (site) => {
      // The report is built once, as the page's first read would: a report that cannot be built is a fault here too.
      site.report();
      if (!posed) {
        refusals.push({
          call: 'serveLocalPage',
          problem:
            'the pose states no `localServer`, and the command served the page - say which port',
        });
        return {
          address: 'http://127.0.0.1:0',
          stopped: Promise.resolve(),
          opened: Promise.resolve(),
          stop: () => {},
        };
      }
      return {
        address: `http://127.0.0.1:${posed.port}`,
        stopped: Promise.resolve(),
        opened: Promise.resolve(),
        stop: () => {},
      };
    },
  };
}
