import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ViewName } from '../builtIn/scenes/names.js';
import { pageScreen } from '../pageScreen.js';
import { inPage } from '../pageWalk.js';
import { type Line, type PageAsk, readPage } from '../readWords.js';

let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
}, 60_000);
afterAll(() => browser?.close(), 60_000);

const linesOf = async (html: string): Promise<Line[]> => {
  await page.setContent(`<!doctype html><style>body { margin: 0 }</style>${html}`);
  return await page.evaluate<Line[]>(inPage(readPage, 'lines'));
};
const wordsOf = async (html: string): Promise<string[]> =>
  (await linesOf(html)).map(({ text }) => text);
const matchesOf = async (html: string, ask: PageAsk): Promise<number> => {
  await linesOf(html);
  return page.evaluate<unknown[]>(inPage(readPage, ask)).then((found) => found.length);
};

const PAY: ViewName = { by: 'text', name: 'Pay' };
const FAR_LEFT = 'position: absolute; left: -9999px';

describe('the words of a page', () => {
  it('gives one line per block, and a field by what it shows', async () => {
    expect(
      await wordsOf(`<p>Two <b>ripe</b><br>pears</p><p hidden>Gone</p>
        <details><summary>Why</summary>Folded</details>
        <p>Name <input value=Plum> <input placeholder=Town> <input type=password value=secret></p>
        <select><option>Pears<option selected>Plums</select>`)
    ).toEqual(['Two ripe pears', 'Why', 'Name Plum Town', 'Plums']);
  });

  it('reads an open shadow root as it is drawn, its slots filled', async () => {
    expect(
      await wordsOf(`<p>Now <x-price><template shadowrootmode=open>only <slot></slot>!</template>
        12</x-price></p><script>
          const host = document.querySelector("x-price");
          host.attachShadow({ mode: "open" }).innerHTML = "only <slot></slot>!";
        </script>`)
    ).toEqual(['Now only 12!']);
  });

  it('reads a frame of the same origin, each line where the page has it', async () => {
    const [line] = await linesOf(
      `<iframe style="position: absolute; left: 100px; top: 50px; border: 0"
        srcdoc="<!doctype html><style>* { margin: 0 }</style><p>Old price</p>"></iframe>`
    );
    expect(line).toMatchObject({ text: 'Old price', box: { x: 100, y: 50 } });
  });

  it('reads the text of ::before and ::after, and no decoration', async () => {
    expect(
      await wordsOf(`<style>
          .price::before { content: "Now " }
          .price::after { content: attr(data-unit) }
          .dot::before { content: "" }
          .fold::after { content: "\\25b8" / "" }
          .bar::before { content: linear-gradient(red, blue) }
          .faded::after { content: "Faded"; opacity: 0 }
        </style>
        <p class=price data-unit=" zl">12</p><p class=dot>Dot</p><p class=fold>Fold</p>
        <p class=bar>Bar</p><p class=faded>Shown</p>`)
    ).toEqual(['Now 12 zl', 'Dot', 'Fold', 'Bar', 'Shown']);
  });

  it('says whether a box is checked', async () => {
    expect(
      await wordsOf(`<p><label><input type=checkbox checked>Agree</label></p>
        <p><label><input type=checkbox>News</label></p>
        <p><input type=radio name=a>Small <input type=radio name=a checked>Large</p>`)
    ).toEqual(['[x] Agree', '[ ] News', '[ ] Small [x] Large']);
  });

  it('leaves out what is transparent or wholly off the page', async () => {
    expect(
      await wordsOf(`<p>Shown</p><p style="opacity: 0">Own</p>
        <div style="opacity: 0"><p>An ancestor's</p></div>
        <p style="${FAR_LEFT}">Left</p>
        <p style="position: fixed; left: 100%; top: 0">Drawer</p>
        <p style="text-indent: -9999px">Indented</p>`)
    ).toEqual(['Shown']);
  });

  it('keeps what the page or a list scrolls to', async () => {
    const list = 'height: 100px; overflow: auto';
    const tall = '<p style="height: 2000px">';
    await linesOf(`<div id=list style="${list}">${tall}First</p><p>Last</p></div>
      <div style="${list}; display: flex; flex-direction: column-reverse">
        <p>Newest</p><p style="height: 2000px; flex: none">Oldest</p></div>
      <p style="margin-top: 1500px">Below the fold</p>`);
    await page.evaluate('list.scrollTop = 1e6; scrollTo(0, 300)');
    const lines = await page.evaluate<Line[]>(inPage(readPage, 'lines'));
    expect(lines.map(({ text }) => text)).toEqual([
      'First',
      'Last',
      'Newest',
      'Oldest',
      'Below the fold',
    ]);
  });

  it('reads a word that blinks for ever, whenever it looks', async () => {
    const blink = '@keyframes blink { 50%, 100% { opacity: 0 } }';
    await linesOf(`<style>${blink}</style>
      <p style="animation: blink 1s steps(1) infinite -0.6s">Hurry</p>`);
    const opacity = () => page.evaluate("getComputedStyle(document.querySelector('p')).opacity");
    await expect.poll(opacity).toBe('0');
    const lines = await page.evaluate<Line[]>(inPage(readPage, 'lines'));
    expect(lines.map(({ text }) => text)).toEqual(['Hurry']);
    await expect.poll(opacity).toBe('0');
  });
});

describe('the matches of a target', () => {
  it('counts no element nobody can see', async () => {
    const shown = '<button>Pay</button>';
    const transparent = '<button style="opacity: 0">Pay</button>';
    const away = `<button style="${FAR_LEFT}">Pay</button>`;
    expect(await matchesOf(shown + transparent + away, { view: PAY })).toBe(1);
  });

  it('finds, taps and presses what is in an open shadow root or a frame', async () => {
    const button = (name: string) =>
      `<button onpointerup="top.document.title += '${name},'">Pay</button>`;
    const inFrame = button('frame').replaceAll('"', '&quot;');
    await page.setContent(`<!doctype html><title></title>${button('page')}<x-pay></x-pay>
      <iframe style="position: absolute; left: 300px; top: 900px; border: 7px solid"
        srcdoc="<!doctype html><p>Total</p>${inFrame}"></iframe>`);
    const inShadow = `<div style="margin-top: 40px"><b id=sum>Sum</b>${button('shadow')}
      <i aria-labelledby=sum>5</i></div>`;
    await page.evaluate((html) => {
      document.querySelector('x-pay')!.attachShadow({ mode: 'open' }).innerHTML = html;
    }, inShadow);

    const screen = pageScreen(page.context(), () => page, {
      address: 'about:blank',
      fullPage: false,
      mocks: () => ({ inFlight: () => [], startedCount: () => 0 }),
      unmocked: () => undefined,
    });
    const { views } = await screen.look({ text: 'Pay' });
    expect(views).toHaveLength(3);
    for (const view of views) await screen.tap(view);
    expect(await page.title()).toBe('page,shadow,frame,');
    await screen.longPress(views[2]);
    expect(await page.title()).toBe('page,shadow,frame,frame,');
    expect((await screen.look({ label: 'Sum' })).views).toHaveLength(1);
  });
});
