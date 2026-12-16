import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ root: '', config: null as Record<string, unknown> | null }));
vi.mock('../../../../helpers/getCwd', () => ({ default: () => app.root }));
vi.mock('../../../../helpers/readAppConfig', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  default: async () => app.config,
}));

import rootComponentFile from '../rootComponentFile';

function appWith(files: string[]): void {
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(app.root, file)), { recursive: true });
    fs.writeFileSync(path.join(app.root, file), '');
  }
}

beforeEach(() => {
  app.root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-root-component-'));
  app.config = null;
});

afterEach(() => {
  fs.rmSync(app.root, { recursive: true, force: true });
});

describe("the app's root component", () => {
  it('is the _layout of the router folder the app config sets, wherever the config is written', async () => {
    app.config = { plugins: [['expo-router', { root: './src/routes/' }]] };
    appWith(['src/routes/_layout.tsx', 'app/_layout.tsx']);

    expect(await rootComponentFile(true)).toEqual({ file: 'src/routes/_layout.tsx', found: true });
  });

  it("is the _layout of Expo's default folder when the config sets none", async () => {
    appWith(['src/app/_layout.tsx', 'app/_layout.tsx']);
    expect(await rootComponentFile(true)).toEqual({ file: 'src/app/_layout.tsx', found: true });
  });

  it('is App at the root or under src for an app without expo-router', async () => {
    appWith(['src/App.jsx']);

    expect(await rootComponentFile(false)).toEqual({ file: 'src/App.jsx', found: true });
  });

  it('is the App file after passing over a folder named like a source file', async () => {
    appWith(['App.tsx/inner.txt', 'App.js']);

    expect(await rootComponentFile(false)).toEqual({ file: 'App.js', found: true });
  });

  it('names the most common file, not found, when the app has none', async () => {
    expect(await rootComponentFile(false)).toEqual({ file: 'App.tsx', found: false });
  });
});
