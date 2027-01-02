import { afterAll, expect, it } from 'vitest';
import { WEB_DEVICES } from '../drawWebScene.js';
import { keepPhoneWidth } from '../keepPhoneWidth.js';
import { closeBrowser, launchBrowser } from '../webScreen.js';

afterAll(closeBrowser);

const phonePage = async (viewport: string) => {
  const context = await (await launchBrowser()).newContext(WEB_DEVICES.mobile);
  await keepPhoneWidth(context);
  const page = await context.newPage();
  await page.route('**/*', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta name="viewport" content="${viewport}"><body></body>`,
    })
  );
  await page.goto('http://app.test/');
  // Wide only once it is drawn, as a page made by a script is.
  await page.evaluate(() => {
    document.body.style.cssText = 'margin: 0; width: 960px; height: 3000px';
    const button = document.body.appendChild(document.createElement('button'));
    button.style.cssText = 'position: absolute; left: 800px; top: 1800px; width: 80px';
    button.onclick = () => (button.textContent = `pressed at ${window.scrollX > 0}`);
  });
  return page;
};

it('keeps the width of the phone when a part of the page is wider, and taps that part', async () => {
  const page = await phonePage('width=device-width, initial-scale=1');
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(390);
  await page.click('button', { timeout: 2_000 });
  expect(await page.textContent('button')).toBe('pressed at true');
  await page.evaluate(() => window.scrollTo(0, window.scrollY));
  expect(await page.evaluate(() => [window.scrollX, visualViewport?.offsetLeft])).toEqual([0, 0]);
});

it('leaves a page made for another width as it is', async () => {
  const page = await phonePage('width=980');
  expect(await page.evaluate(() => window.innerWidth)).toBe(980);
});
