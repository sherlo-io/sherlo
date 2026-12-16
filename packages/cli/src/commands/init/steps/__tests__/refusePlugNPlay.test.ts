import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refusePlugNPlay } from '../refusePlugNPlay';

let root: string;

vi.mock('../../../../helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../helpers')>()),
  getCwd: () => root,
}));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-plug-n-play-'));
  fs.writeFileSync(path.join(root, 'yarn.lock'), '__metadata:\n  version: 8\n');
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a Yarn 2+ app that would install with Plug n Play is refused', () => {
  it('a .yarnrc.yml with nodeLinker pnp refuses and names that line to change', () => {
    fs.writeFileSync(path.join(root, '.yarnrc.yml'), 'nodeLinker: pnp\n');
    let refusal = '';
    try {
      refusePlugNPlay();
    } catch (error) {
      refusal = JSON.stringify(error) + String(error);
    }
    expect(refusal).toContain('Change this line in .yarnrc.yml');
  });

  it('a .yarnrc.yml with nodeLinker node-modules does not refuse', () => {
    fs.writeFileSync(path.join(root, '.yarnrc.yml'), 'nodeLinker: node-modules\n');
    expect(() => refusePlugNPlay()).not.toThrow();
  });

  it('a .yarnrc.yml in a folder above the app settles it, as Yarn reads every one upward', () => {
    fs.writeFileSync(path.join(root, '.yarnrc.yml'), 'nodeLinker: node-modules\n');
    fs.mkdirSync(path.join(root, 'apps', 'mobile'), { recursive: true });
    const appRoot = root;
    root = path.join(appRoot, 'apps', 'mobile');
    expect(() => refusePlugNPlay()).not.toThrow();
    root = appRoot;
  });

  it('no .yarnrc.yml refuses, as Yarn then installs with pnp', () => {
    expect(() => refusePlugNPlay()).toThrow();
  });
});
