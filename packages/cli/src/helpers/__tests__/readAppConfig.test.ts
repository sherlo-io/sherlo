import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SETUP_REQUEST_TIMEOUT_MS } from '../../constants';
import readAppConfig from '../readAppConfig';
import runExpoConfig from '../runExpoConfig';

const shell = vi.hoisted(() => ({
  runs: [] as { command: string; timeoutMs?: number }[],
  answer: '' as string | Error,
}));

vi.mock('../runShellCommand/executeCommand', () => ({
  default: async (run: { command: string; timeoutMs?: number }) => {
    shell.runs.push(run);
    if (shell.answer instanceof Error) throw shell.answer;
    return shell.answer;
  },
}));

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-app-config-'));
  shell.runs = [];
  shell.answer = '';
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the app config setup and the push read', () => {
  it('is the expo object of app.json, read without running Expo', async () => {
    fs.writeFileSync(
      path.join(root, 'app.json'),
      JSON.stringify({ expo: { name: 'Acme Shop', jsEngine: 'jsc' } })
    );

    expect(await readAppConfig(root, runExpoConfig)).toEqual({
      name: 'Acme Shop',
      jsEngine: 'jsc',
    });
    expect(shell.runs).toEqual([]);
  });

  it('is nothing for a bare React Native app.json that has no expo object', async () => {
    fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ name: 'AcmeShop' }));

    expect(await readAppConfig(root, runExpoConfig)).toBeNull();
  });

  it("is what Expo's own reader prints for an app.config.js or app.config.ts, within a time limit", async () => {
    shell.answer = JSON.stringify({ name: 'From Code', extra: { router: { root: 'src/routes' } } });

    for (const file of ['app.config.js', 'app.config.ts']) {
      fs.writeFileSync(path.join(root, file), 'module.exports = {};');
      expect(await readAppConfig(root, runExpoConfig)).toEqual({
        name: 'From Code',
        extra: { router: { root: 'src/routes' } },
      });
      fs.rmSync(path.join(root, file));
    }
    expect(shell.runs.map((run) => run.command)).toEqual([
      'npx expo config --json --type public',
      'npx expo config --json --type public',
    ]);
    expect(shell.runs.every((run) => run.timeoutMs === SETUP_REQUEST_TIMEOUT_MS)).toBe(true);
  });

  it('is null when the app has no config, an unreadable one, or Expo fails to run it', async () => {
    expect(await readAppConfig(root, runExpoConfig)).toBeNull();

    fs.writeFileSync(path.join(root, 'app.json'), '{ not json');
    expect(await readAppConfig(root, runExpoConfig)).toBeNull();

    fs.writeFileSync(path.join(root, 'app.config.js'), 'throw new Error("no");');
    shell.answer = new Error('expo failed');
    expect(await readAppConfig(root, runExpoConfig)).toBeNull();
  });
});
