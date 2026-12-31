// A drawn page kept as one html file that runs nothing and asks the network for nothing.
import type { BrowserContext, Page } from 'playwright-core';
import { within } from './within.js';

const SAVE_MS = 5_000;
const MOST_BYTES = 10 * 1024 * 1024;
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";
const KEPT_KINDS = ['image', 'font', 'stylesheet'];

type Answered = { kind: string; addresses: string[]; type: string; body: Buffer };

/** What the page's requests were answered with: data addresses, and the text of style sheets. */
type Held = { files: Record<string, string>; sheets: Record<string, string>; policy: string };

/** Runs in the page, so it is whole in itself. It reads the page and changes nothing of it. */
function writePage({ files, sheets, policy }: Held): string {
  const DROPPED = ['script', 'noscript', 'template', 'base', 'object', 'embed', 'source', 'track'];
  /** Attributes that load, navigate or run. */
  const LOADS = [
    ...['src', 'srcset', 'sizes', 'href', 'xlink:href', 'srcdoc', 'poster', 'data', 'background'],
    ...['action', 'formaction', 'ping', 'target', 'autofocus', 'nonce', 'integrity'],
  ];
  const KEPT_METAS = ['viewport', 'color-scheme'];
  const VOID = ['area', 'br', 'col', 'hr', 'img', 'input', 'meta', 'wbr'];
  // An animation ends at once, as it does in the picture.
  const STILL =
    '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;' +
    'animation-iteration-count:1!important;transition:none!important}';

  const escaped = (text: string): string =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const absolute = (address: string, base: string): string => {
    try {
      const url = new URL(address, base);
      url.hash = '';
      return url.href;
    } catch {
      return '';
    }
  };
  const dataOf = (address: string, base: string): string | undefined =>
    /^data:/i.test(address) ? address : files[absolute(address, base)];
  const theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const EITHER_THEME = /\b(light\s+dark|dark\s+light)\b/;
  /** Holds or fails as it did here, whichever theme the page is opened in. */
  const inTheme = (css: string): string =>
    css
      .replace(/\(prefers-color-scheme:\s*(light|dark)\)/g, (_, asked) =>
        asked === theme ? '(min-width: 0px)' : '(max-width: 0px)'
      )
      .replace(new RegExp(`(color-scheme:\\s*)${EITHER_THEME.source}`, 'g'), `$1${theme}`);
  const inlined = (css: string, base: string): string =>
    inTheme(css).replace(
      /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)\s]*))\s*\)/g,
      (whole, double, single, bare) => {
        const address: string = double ?? single ?? bare;
        if (/^(#|data:)/i.test(address)) return whole;
        return `url("${dataOf(address, base) ?? 'data:,'}")`;
      }
    );
  const rulesOf = (sheet: CSSStyleSheet): string => {
    if (sheet.disabled) return '';
    const base = sheet.href ?? document.baseURI;
    let rules: CSSRule[];
    try {
      rules = [...sheet.cssRules];
    } catch {
      // Of another origin, the page may not read it: what answered it is read instead.
      const copy = new CSSStyleSheet();
      copy.replaceSync(sheets[absolute(base, base)] ?? '');
      rules = [...copy.cssRules];
    }
    const css = rules
      .map((rule) => {
        if (!('styleSheet' in rule)) return inlined(rule.cssText, base);
        const imported = rule.styleSheet as CSSStyleSheet | null;
        return imported ? rulesOf(imported) : '';
      })
      .join('\n');
    const media = inTheme(sheet.media.mediaText);
    return media ? `@media ${media} {\n${css}\n}` : css;
  };
  const styleOf = (css: string): string =>
    css && `<style>${css.replace(/<\/(?=style)/gi, '<\\/')}</style>`;
  const adopted = (root: Document | ShadowRoot): string =>
    styleOf(root.adoptedStyleSheets.map(rulesOf).join('\n'));

  const attributesOf = (element: Element): Map<string, string> => {
    const kept = new Map<string, string>();
    for (const { name, value } of element.attributes) {
      if (/^on/i.test(name) || LOADS.includes(name) || /^\s*javascript:/i.test(value)) continue;
      kept.set(name, name === 'style' ? inlined(value, element.baseURI) : value);
    }
    return kept;
  };
  const written = (kept: Map<string, string>): string =>
    [...kept]
      .map(([name, value]) => ` ${name}="${escaped(value).replace(/"/g, '&quot;')}"`)
      .join('');

  const write = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escaped(node.nodeValue ?? '');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const element = node as Element;
    let tag = element.localName;
    const base = element.baseURI;
    if (DROPPED.includes(tag)) return '';
    // The others change nothing on screen, and may hold a token.
    if (tag === 'meta' && !KEPT_METAS.includes(element.getAttribute('name') ?? '')) return '';
    if (tag === 'style' || tag === 'link') {
      const { sheet } = element as HTMLStyleElement;
      return sheet ? styleOf(rulesOf(sheet)) : '';
    }

    const kept = attributesOf(element);
    const styled = (more: string) => kept.set('style', `${kept.get('style') ?? ''};${more}`);
    const sized = () => {
      const { width, height } = getComputedStyle(element);
      styled(`width:${width};height:${height}`);
    };
    const href = element.getAttribute('href') ?? element.getAttribute('xlink:href');
    let inside: string | undefined;

    // No script scrolls the saved page: what was scrolled is moved as far instead. A sticky or
    // fixed one stood still.
    const scroller = element.parentElement;
    if (
      scroller &&
      scroller !== element.ownerDocument.scrollingElement &&
      (scroller.scrollLeft || scroller.scrollTop) &&
      !['sticky', 'fixed'].includes(getComputedStyle(element).position)
    ) {
      styled(`translate:${-scroller.scrollLeft}px ${-scroller.scrollTop}px`);
    }

    if ((tag === 'a' || tag === 'area') && href !== null) {
      // Still a link to the page's styles, one that leads nowhere else. Its colour may not be the
      // one of the address it had, visited or not.
      kept.set('href', href.startsWith('#') ? href : '#');
      const { color, textDecoration } = getComputedStyle(element);
      styled(`color:${color};text-decoration:${textDecoration}`);
    } else if (tag === 'image' && href !== null) {
      kept.set('href', dataOf(href, base) ?? 'data:,');
    } else if (href?.startsWith('#')) {
      kept.set('href', href);
    }
    if (tag === 'meta') {
      kept.set('content', (kept.get('content') ?? '').replace(EITHER_THEME, theme));
    } else if (tag === 'img') {
      const image = element as HTMLImageElement;
      const source = image.currentSrc || image.src;
      let data = dataOf(source, base);
      if (!data && source.startsWith('blob:') && image.naturalWidth) {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')!.drawImage(image, 0, 0);
        data = canvas.toDataURL();
      }
      if (data) kept.set('src', data);
      // Its own size may have come from the list of pictures it chose from.
      if (element.hasAttribute('srcset') || element.parentElement?.localName === 'picture') sized();
    } else if (tag === 'video') {
      const poster = element.getAttribute('poster');
      const data = poster && dataOf(poster, base);
      if (data) kept.set('poster', data);
    } else if (tag === 'canvas') {
      sized();
      try {
        kept.set('src', (element as HTMLCanvasElement).toDataURL());
      } catch {
        // One that drew a picture of another origin gives none.
      }
      tag = 'img';
    } else if (tag === 'input') {
      const input = element as HTMLInputElement;
      if (['password', 'hidden', 'file'].includes(input.type)) kept.delete('value');
      else if (['checkbox', 'radio'].includes(input.type)) {
        if (input.checked) kept.set('checked', '');
        else kept.delete('checked');
      } else kept.set('value', input.value);
    } else if (tag === 'option') {
      if ((element as HTMLOptionElement).selected) kept.set('selected', '');
      else kept.delete('selected');
    } else if (tag === 'textarea') {
      inside = escaped((element as HTMLTextAreaElement).value);
    } else if (tag === 'iframe') {
      const framed = (element as HTMLIFrameElement).contentDocument;
      if (framed?.documentElement) kept.set('srcdoc', whole(framed));
      kept.set('sandbox', '');
      inside = '';
    }

    const open = `<${tag}${written(kept)}>`;
    if (VOID.includes(tag)) return open;
    const shadow = element.shadowRoot;
    inside ??=
      (shadow
        ? `<template shadowrootmode="open">${childrenOf(shadow)}${adopted(shadow)}</template>`
        : '') + childrenOf(element);
    // The parser takes the first new line of these away.
    if ((tag === 'pre' || tag === 'textarea') && inside.startsWith('\n')) inside = `\n${inside}`;
    return `${open}${inside}</${tag}>`;
  };
  const childrenOf = (node: Node): string => [...node.childNodes].map(write).join('');
  const whole = (of: Document): string => {
    const root = of.documentElement;
    const head =
      `<head><meta http-equiv="Content-Security-Policy" content="${policy}">` +
      `<meta charset="utf-8">${of.head ? childrenOf(of.head) : ''}</head>`;
    const rest = [...root.childNodes]
      .filter((node) => node !== of.head)
      .map(write)
      .join('');
    const last = adopted(of) + styleOf(STILL);
    const doctype = of.doctype ? '<!doctype html>' : '';
    return `${doctype}<html${written(attributesOf(root))}>${head}${rest}${last}</html>`;
  };
  return whole(document);
}

async function saved(page: Page, answered: Promise<Answered | undefined>[]): Promise<string> {
  const held: Held = { files: {}, sheets: {}, policy: POLICY };
  for (const one of await Promise.all(answered)) {
    if (!one) continue;
    const { kind, addresses, type, body } = one;
    for (const address of addresses) {
      if (kind === 'stylesheet') held.sheets[address] = body.toString('utf8');
      else held.files[address] = `data:${type};base64,${body.toString('base64')}`;
    }
  }
  return page.evaluate(writePage, held);
}

/**
 * Call it before the page loads: it keeps what the page's requests are answered with. The function
 * it returns gives the page as it stands, with those files in it; none when that takes too long, is
 * too large or fails.
 */
export function pageSaver(context: BrowserContext): (page: Page) => Promise<string | undefined> {
  const answered: Promise<Answered | undefined>[] = [];
  context.on('response', (response) => {
    const kind = response.request().resourceType();
    if (!KEPT_KINDS.includes(kind)) return;
    // The page holds the address it asked for, which a redirect leads away from.
    const addresses: string[] = [];
    for (let asked = response.request(); asked; asked = asked.redirectedFrom()!) {
      addresses.push(asked.url().split('#')[0]);
    }
    const type = response.headers()['content-type']?.split(';')[0] ?? '';
    answered.push(
      response.body().then(
        (body) => ({ kind, addresses, type, body }),
        () => undefined
      )
    );
  });
  return async (page) => {
    const html = await within(SAVE_MS, saved(page, answered), 'the page is saved too slowly').catch(
      () => undefined
    );
    return html !== undefined && Buffer.byteLength(html) <= MOST_BYTES ? html : undefined;
  };
}
