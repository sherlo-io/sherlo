/**
 * WHAT A CAPTURE HEARS FROM THE BUNDLER AND WHAT THE EMULATOR MAY REACH - the bundler's line, the
 * proxy that refuses the rest, and the answer about a bundle that does not build. Real local sockets.
 */
import http from "http";
import net from "net";
import type { AddressInfo } from "net";
import { afterEach, expect, it } from "vitest";
import WebSocket, { WebSocketServer } from "ws";
import {
  attach,
  BUNDLER_STAMP,
  LINE_PATH,
  PROTOCOL_VERSION,
} from "../../../../react-native-storybook/metro/sherloLine";
import type { WebSocketServerClass } from "../../../../react-native-storybook/metro/sherloLine";
import { askTheBundlerLine, readBundleFailure, startRefusingProxy } from "..";
import heardByTheServer from "./support/heardByTheServer";

/** What each test left open, closed in reverse order. */
const opened: Array<() => unknown> = [];

afterEach(async () => {
  while (opened.length) await opened.pop()!();
});

/** Listens on `port` of this machine (a free one by default) and answers its number. */
async function listening(server: http.Server, port = 0): Promise<number> {
  await new Promise<void>((resolve) => server.listen(port, resolve));
  opened.push(() => new Promise((resolve) => server.close(resolve)));
  return (server.address() as AddressInfo).port;
}

const sayProtocolVersion = (response: http.ServerResponse) => {
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify({ protocolVersion: PROTOCOL_VERSION }));
};

it("the line works after an idle connection was reset", async () => {
  // A bundler whose HTTP server has closed a kept-open connection by the time a second question
  // comes down it: the question crosses the close on the wire and meets a reset.
  const answered = new WeakSet<object>();
  let resets = 0;
  const bundler = http.createServer((request, response) => {
    if (answered.has(request.socket)) {
      resets += 1;
      // Node 18.3+ has resetAndDestroy; the installed typings do not know it yet.
      (request.socket as unknown as { resetAndDestroy: () => void }).resetAndDestroy();
      return;
    }
    answered.add(request.socket);
    response.setHeader("Connection", "keep-alive");
    response.setHeader("Keep-Alive", "timeout=60");
    sayProtocolVersion(response);
  });
  const sockets = new WebSocketServer({ server: bundler, path: LINE_PATH });
  sockets.on("connection", (socket) => {
    socket.on("message", (data) => {
      const { askId } = JSON.parse(data.toString()) as { askId: string };
      socket.send(JSON.stringify({ action: "reply", askId, reply: { kind: "no-app" } }));
    });
  });
  const port = await listening(bundler);
  const question = { action: "whatIsOnScreen" } as const;

  const first = await askTheBundlerLine({ port, question, patienceMs: 3000 });
  const second = await askTheBundlerLine({ port, question, patienceMs: 3000 });

  expect(first).toEqual({ kind: "said", reply: { kind: "no-app" } });
  expect(second).toEqual({ kind: "said", reply: { kind: "no-app" } });
  expect(resets, "the second question came down the connection the first one left").toBe(0);
});

it("an app with an old stamp is running old code", async () => {
  const bundler = http.createServer((_request, response) => sayProtocolVersion(response));
  attach(bundler, WebSocketServer as unknown as WebSocketServerClass);
  const port = await listening(bundler);

  // An app of an earlier bundler: it says hello, then waits for a capture with another stamp.
  const app = new WebSocket(`ws://localhost:${port}${LINE_PATH}`);
  opened.push(() => app.terminate());
  await new Promise((resolve) => app.once("open", resolve));
  app.send(
    JSON.stringify({
      action: "hello",
      protocolVersion: PROTOCOL_VERSION,
      nativeVersion: "test",
      jsVersion: null,
    }),
  );
  app.send(
    JSON.stringify({
      action: "waitForACapture",
      mode: "testing",
      stories: null,
      answer: null,
      codeStamp: "an-earlier-bundler",
    }),
  );
  await heardByTheServer(app);
  const answer = await askTheBundlerLine({
    port,
    question: { action: "captureStory", sceneId: "chat--conversation" },
    patienceMs: 3000,
  });

  expect(BUNDLER_STAMP).not.toBe("an-earlier-bundler");
  expect(answer).toEqual({ kind: "old-code", appStamp: "an-earlier-bundler" });
});

it("the refusing proxy lets only the bundler and DevTools through", async () => {
  const bundlerPort = await listening(
    http.createServer((_request, response) => response.end("the bundle")),
  );
  await listening(
    http.createServer((_request, response) => response.end("devtools")),
    8097,
  );
  const proxy = await startRefusingProxy(bundlerPort);
  opened.push(() => proxy.stop());

  /** One request sent the way an HTTP client with a proxy sends it: the whole address as the path. */
  const viaProxy = (address: string) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port: proxy.port, path: address }, (response) => {
          let body = "";
          response.on("data", (chunk) => (body += chunk));
          response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
        })
        .on("error", reject);
    });

  expect(await viaProxy(`http://127.0.0.1:${bundlerPort}/index.bundle`)).toEqual({
    status: 200,
    body: "the bundle",
  });
  expect(await viaProxy("http://127.0.0.1:8097/")).toEqual({ status: 200, body: "devtools" });
  expect(proxy.refused()).toEqual([]);

  const refused = [
    "http://analytics.example/ping?id=1",
    // The same machine on another port is neither the bundler nor DevTools.
    `http://127.0.0.1:${bundlerPort + 1}/index.bundle`,
    "http://127.0.0.1:8098/",
  ];
  for (const address of refused) expect((await viaProxy(address)).status, address).toBe(403);
  const secure = await new Promise<string>((resolve, reject) => {
    const socket = net.connect(proxy.port, "127.0.0.1", () => {
      socket.write("CONNECT crash.example:443 HTTP/1.1\r\nHost: crash.example:443\r\n\r\n");
    });
    socket.on("data", (chunk) => resolve(chunk.toString()));
    socket.on("error", reject);
  });
  expect(secure.startsWith("HTTP/1.1 403")).toBe(true);

  const listed = (method: string, url: string) => ({
    method,
    url,
    rule: "emulator-proxy",
    scope: "background",
  });
  expect(proxy.refused()).toEqual([
    ...refused.map((url) => listed("GET", url)),
    listed("CONNECT", "https://crash.example"),
  ]);
});

it("a bundle failure names file, line and message", () => {
  const said = {
    kind: "syntax",
    message: "Unexpected token",
    file: "src/App.tsx",
    line: 12,
    column: 3,
  };

  expect(readBundleFailure(said)).toEqual(said);
});
