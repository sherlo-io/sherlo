import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ root: '', config: null as Record<string, unknown> | null }));
vi.mock('../../../../helpers/getCwd', () => ({ default: () => app.root }));
vi.mock('../../../../helpers/readAppConfig', () => ({ default: async () => app.config }));

import { appName } from '../projectNaming';

beforeEach(() => {
  app.root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-project-naming-'));
  app.config = null;
});

afterEach(() => {
  fs.rmSync(app.root, { recursive: true, force: true });
});

describe("the project's name after the app", () => {
  it("is Expo's display name from the app config, which may be code and not JSON", async () => {
    app.config = { name: '  Acme Shop ' };
    fs.writeFileSync(path.join(app.root, 'package.json'), JSON.stringify({ name: 'acme-shop' }));

    expect(await appName()).toBe('Acme Shop');
  });

  it("is the package's name when the app config names none", async () => {
    fs.writeFileSync(path.join(app.root, 'package.json'), JSON.stringify({ name: 'acme-shop' }));

    expect(await appName()).toBe('acme-shop');
  });

  it("is the folder's name when neither names the app", async () => {
    expect(await appName()).toBe(path.basename(app.root));
  });
});
