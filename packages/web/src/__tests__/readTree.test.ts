import { type Browser, chromium, type Page } from 'playwright-core';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WEB_DEVICES } from '../drawWebScene.js';
import { pageScreen } from '../pageScreen.js';
import { inPage } from '../pageWalk.js';
import { type InspectorData, type InspectorNode, readTree } from '../readTree.js';

let browser: Browser;
let page: Page;
let sharpPage: Page;
let phonePage: Page;
beforeAll(async () => {
  browser = await chromium.launch();
  const viewport = { width: 400, height: 300 };
  page = await browser.newPage({ viewport });
  sharpPage = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  phonePage = await browser.newPage(WEB_DEVICES.mobile);
}, 60_000);
afterAll(() => browser?.close(), 60_000);

const show = (html: string, on = page) =>
  on.setContent(`<!doctype html><style>body { margin: 0 }</style>${html}`);
const treeOf = async (html: string): Promise<InspectorNode> => {
  await show(html);
  const ask = { width: 400, height: 300, fullPage: false };
  return (await page.evaluate<InspectorData>(inPage(readTree, ask))).viewHierarchy;
};
const capture = (of: Page, fullPage: boolean) =>
  pageScreen(of.context(), () => of, {
    address: 'about:blank',
    fullPage,
    check: () => {},
  }).capture();

const everyNode = (node: InspectorNode): InspectorNode[] => [
  node,
  ...(node.children ?? []).flatMap(everyNode),
];
const nodeOf = (root: InspectorNode, tag: string): InspectorNode =>
  everyNode(root).find(({ className }) => className === tag)!;
const boxOf = ({ x, y, width, height }: InspectorNode) => [x, y, width, height];
/** The tags as they hold each other: `div(p span)`. */
const outline = ({ className, children }: InspectorNode): string =>
  className + (children ? `(${children.map(outline).join(' ')})` : '');
const styleOf = (root: InspectorNode, tag: string) => nodeOf(root, tag).properties?.style;
/** The box of the pixels of one colour. */
const paintedBox = (picture: Buffer, red: number, blue: number): number[] => {
  const { width, height, data } = PNG.sync.read(picture);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let at = 0; at < data.length; at += 4) {
    if (data[at] !== red || data[at + 1] !== 0 || data[at + 2] !== blue) continue;
    const [x, y] = [(at / 4) % width, Math.floor(at / 4 / width)];
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + 1);
    bottom = Math.max(bottom, y + 1);
  }
  return [left, top, right - left, bottom - top];
};

describe('the tree of a page', () => {
  it('has the website’s shape, with boxes in pixels of the picture', async () => {
    const html =
      '<main style="margin: 10px 0 0 20px; width: 100px; height: 50.5px; color: red"></main>';
    await show(html);
    await show(html, sharpPage);
    const [plain, sharp] = await Promise.all([capture(page, false), capture(sharpPage, false)]);

    expect(plain.inspectorData).toMatchObject({ density: 1, fontScale: 1 });
    expect(boxOf(nodeOf(plain.inspectorData!.viewHierarchy, 'main'))).toEqual([20, 10, 100, 51]);
    expect(sharp.inspectorData).toMatchObject({ density: 2, fontScale: 1 });
    expect(sharp.inspectorData!.viewHierarchy).toMatchObject({
      ...{ id: 1, className: 'html', isVisible: true, x: 0, y: 0, width: 800, height: 600 },
      ...{ adjustedWidth: 400, adjustedHeight: 300 },
    });
    expect(nodeOf(sharp.inspectorData!.viewHierarchy, 'main')).toEqual({
      ...{ id: 3, className: 'main', isVisible: true, x: 40, y: 20, width: 200, height: 101 },
      ...{ adjustedWidth: 100, adjustedHeight: 51 },
      properties: { style: { color: 'rgb(255, 0, 0)', marginTop: 10, marginLeft: 20 } },
    });
  });

  // A page cannot tell a closed root: the children given to its element are seen as in any other.
  it('looks into open shadow roots and frames, and sees nothing of a closed root', async () => {
    await show(`
      <x-open style="display: block"></x-open>
      <x-shut style="display: block; height: 20px"><u>Given</u></x-shut>
      <iframe style="display: block; border: 5px solid; width: 100px; height: 50px"
        srcdoc="<style>body { margin: 7px }</style><nav style='height: 200px'></nav>"></iframe>`);
    await page.evaluate(() => {
      const inside = '<header><slot></slot></header>';
      const open = document.querySelector('x-open')!;
      open.attachShadow({ mode: 'open' }).innerHTML = inside;
      open.innerHTML = '<em>Slotted</em>';
      document.querySelector('x-shut')!.attachShadow({ mode: 'closed' }).innerHTML = inside;
    });
    await page.frames()[1].waitForSelector('nav');
    const { inspectorData } = await capture(page, false);
    const root = inspectorData!.viewHierarchy;

    expect(outline(root)).toBe('html(body(x-open(header(em)) x-shut(u) iframe(body(nav))))');
    const [frame, nav] = [nodeOf(root, 'iframe'), nodeOf(root, 'nav')];
    expect(boxOf(nav)).toEqual([frame.x + 5 + 7, frame.y + 5 + 7, 86, 43]);
  });

  it('flattens parents with no box and drops what is hidden', async () => {
    const box = 'width: 10px; height: 10px';
    const root = await treeOf(`
      <section style="display: contents"><p style="${box}"></p></section>
      <section style="width: 0; height: 0"><b style="display: block; ${box}"></b></section>
      <section style="visibility: hidden; ${box}"><i style="visibility: visible">i</i></section>
      <section style="opacity: 0; ${box}"><u>u</u></section>
      <section hidden><s>s</s></section>`);
    expect(outline(root)).toBe('html(body(p b i))');
  });

  it('cuts boxes to what clips them, and to the picture', async () => {
    const root = await treeOf(`
      <div style="overflow: hidden; width: 100px; height: 50px">
        <p style="margin: 0; width: 300px; height: 30px"></p>
        <s style="display: block; height: 10px; margin-top: 100px"></s>
        <b style="position: absolute; left: 350px; top: 90px; width: 90px; height: 10px"></b>
      </div>
      <i style="position: absolute; top: 400px">below</i>`);
    expect(outline(root)).toBe('html(body(div(p b)))');
    expect(boxOf(nodeOf(root, 'p'))).toEqual([0, 0, 100, 30]);
    // Placed from outside the clipping parent, so only the picture cuts it.
    expect(boxOf(nodeOf(root, 'b'))).toEqual([350, 90, 50, 10]);
  });

  it('cuts by a svg, by contained paint, and by each axis of a scale', async () => {
    const root = await treeOf(`
      <style>div { width: 50px; height: 50px } div > * { display: block; height: 60px }</style>
      <svg width="100" height="100" style="position: absolute; left: 200px"></svg>
      <svg width="100" height="100" style="margin: 0 0 0 100px; vertical-align: top">
        <rect x="50" y="50" width="200" height="150" /></svg>
      <div style="contain: paint"><p style="margin: 0; width: 200px"></p></div>
      <div style="overflow: hidden; transform: scaleX(0.5)"><b></b></div>
      <div style="overflow: hidden; transform: scaleY(0.5)"><i></i></div>`);
    expect(boxOf(nodeOf(root, 'rect'))).toEqual([150, 50, 50, 50]);
    expect(boxOf(nodeOf(root, 'p'))).toEqual([0, 100, 50, 50]);
    expect(boxOf(nodeOf(root, 'b'))).toEqual([13, 150, 25, 50]);
    expect(boxOf(nodeOf(root, 'i'))).toEqual([0, 213, 50, 25]);
  });

  it.each([true, false])('lies on the pixels of a scrolled page, whole: %s', async (fullPage) => {
    await show(`
      <div style="height: 200px"></div>
      <p style="margin: 0 0 0 30px; width: 50px; height: 40px; background: rgb(255, 0, 0)"></p>
      <div style="height: 900px"></div>
      <b style="position: fixed; left: 200px; top: 20px; width: 60px; height: 30px;
        background: rgb(0, 0, 255)"></b>`);
    await page.evaluate(() => scrollTo(0, 150));
    const { picture, inspectorData } = await capture(page, fullPage);
    const { width, height } = PNG.sync.read(picture);
    const root = inspectorData!.viewHierarchy;
    expect(boxOf(root)).toEqual([0, 0, width, height]);
    expect(boxOf(nodeOf(root, 'p'))).toEqual(paintedBox(picture, 255, 0));
    expect(boxOf(nodeOf(root, 'b'))).toEqual(paintedBox(picture, 0, 255));
  });

  it.each([
    ['width=device-width', false],
    ['width=device-width', true],
    ['width=device-width, initial-scale=1', false],
    ['', false],
  ])('lies on the pixels of a phone’s page: "%s", whole: %s', async (content, fullPage) => {
    await show(
      `${content && `<meta name="viewport" content="${content}">`}
      <div style="width: 780px; height: 1px"></div>
      <p style="margin: 99px 0 0 40px; width: 100px; height: 100px; background: rgb(255, 0, 0)">
      </p><div style="height: 2000px"></div>`,
      phonePage
    );
    const { picture, inspectorData } = await capture(phonePage, fullPage);
    const painted = paintedBox(picture, 255, 0);
    // Zoomed out, a box can end within a pixel, and that one is of a mixed colour.
    boxOf(nodeOf(inspectorData!.viewHierarchy, 'p')).forEach((side, at) =>
      expect(Math.abs(side - painted[at])).toBeLessThanOrEqual(1)
    );
  });

  it('lies on the pixels of a frame with a padding and a scale', async () => {
    await show(`
      <iframe style="display: block; border: 4px solid; padding: 20px; width: 200px;
        height: 100px; transform: scale(0.5, 2); transform-origin: 0 0"
        srcdoc="<style>body { margin: 0 }</style>
          <p style='margin: 0; width: 60px; height: 30px; background: rgb(255, 0, 0)'></p>
          <b style='display: block; height: 900px; background: rgb(0, 0, 255)'></b>"></iframe>`);
    const { picture, inspectorData } = await capture(page, false);
    const root = inspectorData!.viewHierarchy;
    expect(boxOf(nodeOf(root, 'p'))).toEqual(paintedBox(picture, 255, 0));
    expect(boxOf(nodeOf(root, 'b'))).toEqual(paintedBox(picture, 0, 255));
  });

  it('lets nothing cut an open dialog or popover', async () => {
    await show(`
      <div style="overflow: hidden; transform: translate(0); width: 50px; height: 50px">
        <dialog style="outline: 0; border: 0; padding: 0; width: 104px; height: 50px;
          background: rgb(255, 0, 0)"></dialog>
        <nav popover style="position: absolute; inset: 100px auto auto 260px; border: 0;
          margin: 0; padding: 0; width: 98px; height: 48px; background: rgb(0, 0, 255)"></nav>
      </div>
      <p>After</p>`);
    await page.evaluate(() => {
      document.querySelector('dialog')!.showModal();
      document.querySelector('nav')!.showPopover();
    });
    const { picture, inspectorData } = await capture(page, false);
    const root = inspectorData!.viewHierarchy;
    expect(outline(root)).toBe('html(body(p div(dialog nav)))');
    expect(boxOf(nodeOf(root, 'dialog'))).toEqual(paintedBox(picture, 255, 0));
    expect(boxOf(nodeOf(root, 'nav'))).toEqual(paintedBox(picture, 0, 255));
  });

  it('puts an open dialog last, whatever layer it is written in', async () => {
    await show(`
      <div style="position: relative; z-index: 1">Page<dialog>Sure?</dialog></div>
      <section style="opacity: 0.9; height: 0"><nav popover>Menu</nav></section>
      <main style="position: relative; z-index: 2">Main</main>`);
    await page.evaluate(() => {
      document.querySelector('dialog')!.showModal();
      document.querySelector('nav')!.showPopover();
    });
    const { inspectorData } = await capture(page, false);
    expect(outline(inspectorData!.viewHierarchy)).toBe('html(body(main div(dialog) nav))');
  });

  it('puts what is painted over the others after them', async () => {
    const root = await treeOf(`
      <div><header style="position: sticky; top: 0; z-index: 10">Bar</header></div>
      <section style="position: fixed; z-index: 5"><u style="position: absolute">Float</u></section>
      <aside style="position: relative">Placed</aside>
      <main>Main</main>
      <nav style="position: relative; z-index: -1">Under</nav>`);
    expect(outline(root)).toBe('html(body(nav main aside u div(header)))');
  });

  it('keeps at most 1500 nodes: plain wrappers go first, then the deepest', async () => {
    const cell = '<i style="display: block; height: 1px"></i>';
    const wrapped = await treeOf(`<div><div><p>${cell.repeat(200)}</p></div></div>`);
    expect(outline(wrapped)).toContain('body(div(div(p(');

    const row = `<div><div><p style="margin: 0">${cell}</p></div></div>`;
    const merged = everyNode(
      await treeOf(`<main style="columns: 9">${row.repeat(600)}</main><nav>end</nav>`)
    );
    expect(merged.filter(({ className }) => className === 'i')).toHaveLength(600);
    expect(merged.some(({ className }) => className === 'div')).toBe(false);

    const cut = await treeOf(
      `<main style="padding: 5px"><p><b>deep</b></p></main>
      <section style="columns: 9">${cell.repeat(1_600)}</section>`
    );
    expect(everyNode(cut)).toHaveLength(1_500);
    expect(outline(cut).slice(0, 30)).toBe('html(body(main(p) section(i i ');
  });

  it('tells no text, field value, attribute or address', async () => {
    await show(`
      <style>p::before { content: 'Secret before' }
        p { --secret: 1px; transition: --secret 1s }</style>
      <p id="secret-id" data-testid="secret-test" aria-label="Secret name" title="Secret title"
        style="background-image: url('https://secret.test/a(1).png'), url(data:image/png;secret);
          filter: url(#secret); height: 20px">Secret text</p>
      <ul style="list-style-type: 'secret'"><li>Secret item</li></ul>
      <input type="password" value="secret-password"><input placeholder="Secret hint">
      <textarea></textarea>`);
    await page.fill('textarea', 'secret typed');
    const { inspectorData } = await capture(page, false);

    expect(JSON.stringify(inspectorData)).not.toMatch(/secret|content"/i);
    const root = inspectorData!.viewHierarchy;
    expect(nodeOf(root, 'p').properties!.style).toMatchObject({
      backgroundImage: 'url(...), url(...)',
      filter: 'url(...)',
    });
    expect(outline(root)).toBe('html(body(ul(li) input input textarea p))');
  });

  it('writes pixels as numbers, colours as rgb(), and only what is not usual', async () => {
    const root = await treeOf(`
      <button style="background: oklch(0 0 0 / 0.5); border: 0; padding: 4px 8px;
        line-height: 1.5; font-size: 20px; font-weight: 700">Go</button><h1>Usual</h1>`);
    expect(nodeOf(root, 'button').properties!.style).toMatchObject({
      ...{ backgroundColor: 'rgba(0, 0, 0, 0.5)', lineHeight: 30, fontSize: 20 },
      ...{ paddingTop: 4, paddingLeft: 8 },
    });
    expect(nodeOf(root, 'h1').properties).toBeUndefined();
  });

  it('tells no style of a page that has none, however tall', async () => {
    // The first tall picture of a page is what changes the name of its default font.
    const freshPage = await browser.newPage({ viewport: { width: 400, height: 300 } });
    const tags = '<form>a</form><input><textarea></textarea><hr><ul><li>a</li></ul>';
    await show(
      `${tags}<iframe srcdoc="<p>a</p>"></iframe>
      <div><i style="display: block; height: 900px"></i></div>`,
      freshPage
    );
    const { inspectorData } = await capture(freshPage, true);
    await freshPage.close();
    expect(nodeOf(inspectorData!.viewHierarchy, 'iframe').children).toHaveLength(1);
    const styled = everyNode(inspectorData!.viewHierarchy).filter(({ properties }) => properties);
    expect(styled.map(({ className, properties }) => [className, properties!.style])).toEqual([
      ['body', { marginTop: 0, marginRight: 0, marginBottom: 0, marginLeft: 0 }],
      ['i', { display: 'block' }],
    ]);
  });

  it('has the boxes below the first screen, and none past the end of a cut picture', async () => {
    await show(`<nav style="height: 500px"></nav><main style="height: 300px"></main>
      <footer style="height: 300px"></footer>`);
    const screen = pageScreen(page.context(), () => page, {
      ...{ address: 'about:blank', fullPage: false, check: () => {} },
    });
    const { inspectorData } = await screen.capture(undefined, { height: 600, isMoving: false });
    const root = inspectorData!.viewHierarchy;
    expect(boxOf(root)).toEqual([0, 0, 400, 600]);
    expect(boxOf(nodeOf(root, 'main')).slice(0, 2)).toEqual([0, 500]);
    expect(nodeOf(root, 'footer')).toBeUndefined();
  });

  it('keeps every node of the first screen when a long page has too many', async () => {
    // Deeper than the rest, so an order by level alone would cut them.
    const deep = `<aside><p><b><u>${'<s>a</s>'.repeat(5)}</u></b></p></aside>`;
    await show(`<section style="height: 400px">${deep}</section>${'<h2>b</h2>'.repeat(1_600)}`);
    const ask = { width: 400, height: 60_000, fullPage: true };
    const { viewHierarchy } = await page.evaluate<InspectorData>(inPage(readTree, ask));
    const tags = everyNode(viewHierarchy).map(({ className }) => className);
    expect(tags.filter((tag) => tag === 's')).toHaveLength(5);
    expect(tags.filter((tag) => tag === 'h2').length).toBeGreaterThan(1_000);
    expect(tags.length).toBeLessThanOrEqual(1_500);
  });

  it('tells a set style of a field', async () => {
    const root = await treeOf('<input style="box-sizing: border-box">');
    expect(styleOf(root, 'input')).toEqual({ boxSizing: 'border-box' });
  });

  it('tells the colour that was set, however see-through', async () => {
    const root = await treeOf(`
      <p style="background: color-mix(in oklab, rgb(59 130 246) 10%, transparent)">p</p>
      <b style="color: oklch(0.55 0.2 20)">b</b>
      <i style="color: oklch(0.55 0.2 20 / 0.02)">i</i>`);
    expect(styleOf(root, 'p')).toMatchObject({ backgroundColor: 'rgba(59, 130, 246, 0.1)' });
    expect(styleOf(root, 'b')).toMatchObject({ color: 'rgb(204, 36, 61)' });
    expect(styleOf(root, 'i')).toMatchObject({ color: 'rgba(204, 36, 61, 0.02)' });
  });

  it('writes a very long length as a number', async () => {
    const root = await treeOf('<p style="border-radius: calc(infinity * 1px)">p</p>');
    expect(styleOf(root, 'p')!.borderTopLeftRadius).toBeGreaterThan(1e7);
  });

  it('tells only the offsets that are set', async () => {
    const root = await treeOf(`
      <div style="position: relative">Placed</div>
      <header style="position: fixed; top: 0; width: 100%; height: 50px">Bar</header>`);
    expect(styleOf(root, 'div')).toEqual({ position: 'relative' });
    expect(styleOf(root, 'header')).toEqual({ position: 'fixed', top: 0 });
  });

  it('is read with an endless animation as in the picture', async () => {
    await show(`
      <style>@keyframes away { from { margin-left: 100px } to { margin-left: 200px } }</style>
      <p style="width: 50px; height: 20px; margin-left: 5px; animation: away 1s infinite"></p>`);
    const { inspectorData } = await capture(page, false);
    expect(nodeOf(inspectorData!.viewHierarchy, 'p').x).toBe(5);
  });

  it('leaves the page as it was', async () => {
    await treeOf('<p>One</p>');
    expect(await page.evaluate(() => document.querySelectorAll('iframe').length)).toBe(0);
  });

  it('leaves the picture and the words when it cannot be read', async () => {
    await show('<p>Still here</p>');
    await page.evaluate(() => {
      Object.defineProperty(window, 'OffscreenCanvas', { value: undefined });
    });
    const captured = await capture(page, false);
    expect(captured.picture.length).toBeGreaterThan(0);
    expect(captured.words).toEqual(['Still here']);
    expect(captured).not.toHaveProperty('inspectorData');
  });
});
