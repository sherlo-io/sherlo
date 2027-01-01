// A project with a scene held open, and the servers it asks: all gone after the test file.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, vi } from 'vitest';
import { WHERE_A_MOCK_GOES } from '../builtIn/scenes/index.js';
import {
  openSceneStream,
  type SceneStream,
  type StreamInput,
  type StreamMessage,
} from '../openSceneStream.js';
import { linkPackage } from './fixtures/linkPackage.js';

const projects: string[] = [];
const servers: Server[] = [];
const opened: Extract<SceneStream, { kind: 'opened' }>[] = [];

/** How a gap is told: what starts it and what ends it. */
export const NO_RULE = 'no mock rule matches';
export const ADD_ONE = `. Add a mockRequest for it to the scene. ${WHERE_A_MOCK_GOES}`;

export const closeAll = () => Promise.all(opened.map((scene) => scene.close()));

afterAll(async () => {
  await closeAll();
  for (const server of servers) server.close().closeAllConnections();
  await Promise.all(projects.map((root) => rm(root, { recursive: true, force: true })));
});

export async function write(root: string, path: string, content: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
}

/** A project with these files. */
export async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'sherlo-live-'));
  projects.push(root);
  const all = { 'package.json': '{ "name": "live-project" }', ...files };
  for (const [path, content] of Object.entries(all)) await write(root, path, content);
  await linkPackage(root);
  return root;
}

/** What the page of an opened stream sends. */
const receiveOf = (scene: SceneStream) => (input: StreamInput) => {
  if (scene.kind !== 'opened') throw new Error(scene.message);
  scene.receive(input);
};

export async function open(cwd: string, sceneId?: string, signal?: AbortSignal) {
  const told: StreamMessage[] = [];
  const scene = await openSceneStream({ cwd, sceneId, tell: (each) => told.push(each), signal });
  if (scene.kind === 'opened') opened.push(scene);
  /** The messages of one type, in the order they came. */
  const of = <Type extends StreamMessage['type']>(type: Type) =>
    told.filter((each): each is Extract<StreamMessage, { type: Type }> => each.type === type);
  const shown = () => of('state').filter((each) => each.state === 'shown').length;
  const said = (kind: 'gap' | 'problem') =>
    kind === 'gap'
      ? of('gap').map((each) => each.message)
      : of('state').flatMap((each) => (each.state === 'problem' ? [each.message!] : []));
  return { scene, receive: receiveOf(scene), told, of, shown, said };
}

export const until = (check: () => void) => vi.waitFor(check, { timeout: 6_000, interval: 25 });

/**
 * Writes the file as an edit and waits for what it leads to. Written again when nothing comes:
 * macOS loses an edit made just as another watch of the process starts or ends, and tests that run
 * together do that all the time.
 */
export async function edit(
  root: string,
  path: string,
  content: string,
  check: () => void
): Promise<void> {
  let writing = write(root, path, content);
  const again = setInterval(() => (writing = write(root, path, content)), 1_000);
  try {
    await vi.waitFor(check, { timeout: 4_000, interval: 25 });
  } finally {
    clearInterval(again);
    // Else it could land after the next edit.
    await writing;
  }
}

export async function listen(server: Server): Promise<number> {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return (server.address() as AddressInfo).port;
}

/** Serves the one page at every address, and keeps the methods it was asked with. */
export async function pageServer(page: string) {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(request.method!);
    response.setHeader('content-type', 'text/html').end(page);
  });
  return { url: `http://127.0.0.1:${await listen(server)}`, asked };
}
