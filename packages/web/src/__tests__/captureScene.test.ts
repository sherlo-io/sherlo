import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captureRig } from './fixtures/captureRig.js';

const { capture, png } = captureRig();

describe('a web scene in a real browser', () => {
  it('keeps the picture, the words and the device once the play is done', async () => {
    expect(await capture('second-slide')).toMatchObject({
      kind: 'scene',
      words: ['Second slide', 'Plum Next Break Twin Twin'],
      pageErrors: [],
      device: { browser: 'chromium', screenWidth: 1280, screenHeight: 800, scale: 1 },
    });
    expect(existsSync(png('second-slide'))).toBe(true);
  });

  it('tells the errors the page threw', async () => {
    expect((await capture('broken')).pageErrors).toEqual(['boom']);
  });
});
