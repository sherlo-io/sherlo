import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import packageManagerCommand from '../packageManagerCommand';

const project = vi.hoisted(() => ({ folder: '' }));

vi.mock('../../../../seams/getCwd', () => ({ default: () => project.folder }));

beforeEach(() => {
  project.folder = fs.mkdtempSync(path.join(os.tmpdir(), 'package-manager-command-'));
  fs.writeFileSync(path.join(project.folder, 'package.json'), JSON.stringify({ name: 'app' }));
  fs.writeFileSync(path.join(project.folder, 'yarn.lock'), '# yarn lockfile v1\n');
});

afterEach(() => {
  fs.rmSync(project.folder, { recursive: true, force: true });
});

describe('a refusal names the command in the project package manager', () => {
  it("a refusal's command is the project's own package manager line", async () => {
    expect(await packageManagerCommand('add', ['react-native'])).toBe('yarn add react-native');
    expect(await packageManagerCommand('install')).toBe('yarn install');
  });
});
