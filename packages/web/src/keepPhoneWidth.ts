import type { BrowserContext } from 'playwright-core';

/**
 * On a phone, Chromium zooms out of a page with a part wider than the screen: the window then counts
 * as that wide, and a scroll moves the zoom instead of the page. Playwright aims its taps wrong there,
 * and nothing can put the page back. So a page made for the phone's width keeps that width. Chromium
 * tells a page nothing when it zooms out, so the tag is completed as soon as the page has it.
 */
export const keepPhoneWidth = (context: BrowserContext): Promise<unknown> =>
  context.addInitScript(() => {
    if (window !== window.top) return;
    const complete = (): void => {
      for (const tag of document.querySelectorAll<HTMLMetaElement>('meta[name="viewport"]')) {
        const phoneWide = tag.content.includes('device-width');
        if (phoneWide && !tag.content.includes('minimum-scale')) tag.content += ', minimum-scale=1';
      }
    };
    new MutationObserver(complete).observe(document, {
      subtree: true,
      childList: true,
      attributeFilter: ['content'],
    });
  });
