import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import packageJson from '../../package.json' with { type: 'json' };

it('names the one command that installs the browser this package draws in', async () => {
  // Read as the browser library loads, so it is loaded after.
  vi.stubEnv('PLAYWRIGHT_BROWSERS_PATH', join(tmpdir(), 'no-browsers-here'));
  const { launchBrowser } = await import('../webScreen.js');
  await expect(launchBrowser()).rejects.toThrow(
    `Run: npx playwright-core@${packageJson.dependencies['playwright-core']} install --only-shell chromium`
  );
});
