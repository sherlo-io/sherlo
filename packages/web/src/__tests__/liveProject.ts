// A project with a scene held open, and the servers it asks: all gone after the test file.
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, vi } from 'vitest';
import { type LiveScene, type LiveSceneNews, openLiveScene } from '../openLiveScene.js';

const projects: string[] = [];
const servers: Server[] = [];
const opened: Extract<LiveScene, { kind: 'opened' }>[] = [];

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

/** A project that takes the built package, as an installed one does. */
export async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'sherlo-live-'));
  projects.push(root);
  const all = { 'package.json': '{ "name": "live-project" }', ...files };
  for (const [path, content] of Object.entries(all)) await write(root, path, content);
  await mkdir(join(root, 'node_modules/@sherlo'), { recursive: true });
  await symlink(
    fileURLToPath(new URL('../..', import.meta.url)),
    join(root, 'node_modules/@sherlo/web')
  );
  return root;
}

export async function open(cwd: string, sceneId: string, signal?: AbortSignal) {
  const news: LiveSceneNews[] = [];
  const scene = await openLiveScene({
    cwd,
    sceneId,
    tell: (each) => news.push(each),
    signal,
    headless: true,
  });
  if (scene.kind === 'opened') opened.push(scene);
  const shown = () => news.filter((each) => each.kind === 'shown').length;
  const said = (kind: 'gap' | 'problem') =>
    news.flatMap((each) => (each.kind === kind ? [each.message] : []));
  return { scene, shown, said };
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
