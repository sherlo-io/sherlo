// The elements of a page with their boxes and styles: what the website's Inspector shows.
import type { Corner, PageWalk } from './pageWalk.js';

/** The shape is the website's own, as React Native sends it. */
export type InspectorNode = {
  id: number;
  /** The element's tag. */
  className: string;
  isVisible: boolean;
  /** In pixels of the picture. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** In CSS pixels. */
  adjustedWidth: number;
  adjustedHeight: number;
  properties?: { style: Record<string, string | number> };
  children?: InspectorNode[];
};

export type InspectorData = {
  viewHierarchy: InspectorNode;
  /** Pixels of the picture in one CSS pixel. */
  density: number;
  fontScale: number;
};

/** The picture's size in its own pixels, and whether it is of the whole page or the viewport. */
export type TreeAsk = { width: number; height: number; fullPage: boolean };

/**
 * Runs inside the page (see `inPage`), so it uses nothing of this module. It tells boxes, tags and
 * the listed styles only: no text, attribute or field value, and no address.
 */
export function readTree(walk: PageWalk, picture: TreeAsk): InspectorData {
  const MOST_NODES = 1_500;
  const INHERITED = [
    ...['color', 'fontFamily', 'fontWeight', 'fontStyle', 'fontSize', 'lineHeight'],
    ...['letterSpacing', 'wordSpacing', 'textAlign', 'textIndent', 'textTransform', 'textShadow'],
    ...['textUnderlineOffset', 'whiteSpace', 'wordBreak', 'overflowWrap'],
    ...['listStyleType', 'listStylePosition', 'listStyleImage', 'fill', 'stroke', 'strokeWidth'],
  ];
  // No width and height: the box tells them.
  const NOT_INHERITED = [
    ...['position', 'zIndex', 'top', 'right', 'bottom', 'left', 'float', 'clear', 'display'],
    ...['overflowX', 'overflowY', 'gridTemplateColumns', 'gridTemplateRows', 'gridAutoColumns'],
    ...['gridAutoRows', 'gridAutoFlow', 'gridColumnStart', 'gridColumnEnd', 'gridRowStart'],
    ...['gridRowEnd', 'flexGrow', 'flexShrink', 'flexBasis', 'flexDirection', 'flexWrap'],
    ...['alignItems', 'alignSelf', 'alignContent', 'justifyContent', 'justifyItems', 'justifySelf'],
    ...['order', 'rowGap', 'columnGap', 'aspectRatio', 'boxSizing'],
    ...['minWidth', 'maxWidth', 'minHeight', 'maxHeight'],
    ...['marginTop', 'marginRight', 'marginBottom', 'marginLeft'],
    ...['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'],
    ...['borderWidth', 'borderColor', 'borderStyle', 'borderTopLeftRadius', 'borderTopRightRadius'],
    ...['borderBottomRightRadius', 'borderBottomLeftRadius', 'outline', 'boxShadow'],
    ...['backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition'],
    ...['backgroundRepeat', 'backgroundClip', 'opacity', 'filter', 'backdropFilter'],
    ...['mixBlendMode', 'clipPath', 'textDecorationLine', 'textDecorationThickness'],
    ...['textOverflow', 'transform', 'translate', 'rotate', 'scale', 'perspective'],
    ...['backfaceVisibility', 'objectFit', 'objectPosition'],
    ...['transitionProperty', 'transitionDuration', 'transitionTimingFunction', 'transitionDelay'],
    ...['animationName', 'animationDuration', 'animationTimingFunction', 'animationDelay'],
  ];

  const { styleOf, parentOf, isShown, nodesIn, frameIn, asPictured } = walk;
  const { pageCorner, placedAt, stretchOf } = walk;
  // A phone zooms a page wider than its screen out, but a picture of the whole page is not zoomed.
  const zoom = picture.fullPage ? 1 : window.visualViewport!.scale;
  const scale = window.devicePixelRatio * zoom;

  /** In CSS pixels from the picture's top left corner. */
  type Box = { left: number; top: number; right: number; bottom: number };
  type Kept = {
    element: Element;
    box: Box;
    children: Kept[];
    /** What is painted over the others has the higher one. */
    layer: number;
    style?: Record<string, string>;
  };
  /** What cuts a box off, by its position: one placed from outside a clipping parent is not cut. */
  type Cuts = { flow: Box; absolute: Box; fixed: Box; window: Box };
  const cutOnlyBy = (box: Box): Cuts => ({ flow: box, absolute: box, fixed: box, window: box });

  const overlapOf = (a: Box, b: Box): Box => ({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  });
  const pixelsOf = ({ left, top, right, bottom }: Box) => {
    const x = Math.round(left * scale);
    const y = Math.round(top * scale);
    return {
      x,
      y,
      width: Math.round(right * scale) - x,
      height: Math.round(bottom * scale) - y,
    };
  };

  /** What an element shows of what it holds: its box inside the border, if it hides or scrolls. */
  const cutBy = (element: Element, style: CSSStyleDeclaration, whole: DOMRect): Box => {
    const cut = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    const isInline = style.display === 'inline' && element.localName !== 'svg';
    if (isInsideSvg(element) || isInline) return cut;
    const { body, documentElement } = element.ownerDocument;
    // The browser moves the body's own hiding to the window.
    const isWindows = element === body && styleOf(documentElement).overflow === 'visible';
    const isContained = /paint|strict|content/.test(style.contain);
    const isCut = (overflow: string): boolean =>
      isContained || (overflow !== 'visible' && !isWindows);
    const stretch = stretchOf(element, whole);
    if (isCut(style.overflowX)) {
      cut.left = whole.left + element.clientLeft * stretch.x;
      cut.right = cut.left + element.clientWidth * stretch.x;
    }
    if (isCut(style.overflowY)) {
      cut.top = whole.top + element.clientTop * stretch.y;
      cut.bottom = cut.top + element.clientHeight * stretch.y;
    }
    return cut;
  };
  const isInsideSvg = (element: Element): boolean => !!(element as SVGElement).ownerSVGElement;
  const holdsFixed = (style: CSSStyleDeclaration): boolean =>
    [style.transform, style.translate, style.rotate, style.scale, style.perspective].some(
      (value) => value !== 'none'
    ) ||
    [style.filter, style.backdropFilter].some((value) => value !== 'none') ||
    /paint|layout|strict|content/.test(style.contain) ||
    /transform|perspective|filter/.test(style.willChange);

  /** An element's own layer, and whether all it holds is painted in that one. */
  const layerOf = (
    element: Element,
    style: CSSStyleDeclaration,
    isOnTop: boolean
  ): { own: number; holdsAll: boolean } => {
    if (isOnTop) return { own: Infinity, holdsAll: true };
    if (style.display === 'contents' || isInsideSvg(element)) return { own: 0, holdsAll: false };
    const isPlaced = style.position !== 'static';
    const parent = parentOf(element);
    const hasIndex =
      style.zIndex !== 'auto' &&
      (isPlaced || (parent !== null && /flex|grid/.test(styleOf(parent).display)));
    const isApart =
      hasIndex ||
      /fixed|sticky/.test(style.position) ||
      style.opacity !== '1' ||
      style.mixBlendMode !== 'normal' ||
      style.isolation === 'isolate' ||
      style.clipPath !== 'none' ||
      holdsFixed(style);
    const index = hasIndex ? Number(style.zIndex) : 0;
    // Over what is not placed, and under an index of 1.
    const own = index === 0 && (isPlaced || isApart) ? 0.5 : index;
    return { own, holdsAll: isApart || element.localName === 'iframe' };
  };

  /**
   * A tall picture changes the name of the browser's default font, and a page keeps the old one
   * until its root is styled again: any rule for the root does that, and none of the page sees it.
   */
  const refreshStyles = (of: Document): void => {
    const sheet = new of.defaultView!.CSSStyleSheet();
    sheet.replaceSync(':root { --sherlo: 1 }');
    of.adoptedStyleSheets.push(sheet);
    void of.defaultView!.getComputedStyle(of.documentElement).fontFamily;
    of.adoptedStyleSheets.pop();
  };

  /**
   * The visible elements from this one down, in the order they are painted: the website takes the
   * last one under the cursor. Those in one that is not kept stand in its place.
   */
  const collect = (element: Element, corner: Corner, around: Cuts): Kept[] => {
    const style = styleOf(element);
    if (style.display === 'none') return [];
    const isOnTop = element.matches(':modal, :popover-open');
    const cuts = isOnTop ? cutOnlyBy(around.window) : around;
    const whole = placedAt(element.getBoundingClientRect(), corner);
    const cut =
      style.position === 'fixed'
        ? cuts.fixed
        : style.position === 'absolute'
          ? cuts.absolute
          : cuts.flow;
    const box = overlapOf(whole, cut);
    const isBoxed = style.display !== 'contents';

    const collectInside = (): Kept[] => {
      if (element.localName === 'iframe') {
        const inner = frameIn(element as HTMLIFrameElement, corner);
        if (!inner) return [];
        refreshStyles(inner.body.ownerDocument);
        const { innerWidth, innerHeight } = inner.body.ownerDocument.defaultView!;
        const shown = placedAt(new DOMRect(0, 0, innerWidth, innerHeight), inner.corner);
        return collect(inner.body, inner.corner, cutOnlyBy(overlapOf(cut, shown)));
      }
      const flow = isBoxed ? overlapOf(cut, cutBy(element, style, whole)) : cuts.flow;
      const fixed = isBoxed && holdsFixed(style) ? flow : cuts.fixed;
      const isPlaced = isBoxed && (style.position !== 'static' || holdsFixed(style));
      const absolute = isPlaced ? flow : cuts.absolute;
      const inside = { flow, absolute, fixed, window: cuts.window };
      return [...nodesIn(element)].flatMap((node) =>
        node.nodeType === Node.ELEMENT_NODE ? collect(node as Element, corner, inside) : []
      );
    };
    const children = collectInside().sort((a, b) => a.layer - b.layer);
    const { own, holdsAll } = layerOf(element, style, isOnTop);
    const { width, height } = pixelsOf(box);
    if (isBoxed && width > 0 && height > 0 && isShown(element)) {
      // One that holds a raised element goes as high, or what comes later would hide that one.
      // An open dialog or popover is over the whole page, wherever it is written.
      const highest = children.at(-1)?.layer ?? own;
      const layer = !holdsAll || highest === Infinity ? Math.max(own, highest) : own;
      return [{ element, box, children, layer }];
    }
    if (!holdsAll) return children;
    return children.map((child) => (child.layer === Infinity ? child : { ...child, layer: own }));
  };

  // An empty page of its own tells how a tag looks when nobody styles it. It is no part of the
  // body, so it is not walked.
  const plainPage = document.createElement('iframe');
  // With no width at all, a line's border would change its margin.
  plainPage.style.cssText = 'position: fixed; width: 1000px; height: 0; visibility: hidden';
  const defaults = new Map<string, Record<string, string>>();
  const valuesOf = (style: CSSStyleDeclaration): Record<string, string> => {
    const values: Record<string, string> = {};
    for (const name of [...INHERITED, ...NOT_INHERITED]) {
      values[name] = (style as unknown as Record<string, string>)[name];
    }
    return values;
  };
  const defaultsOf = (element: Element): Record<string, string> => {
    // A checkbox and a text field are one tag that looks two ways.
    const type = element.localName === 'input' ? (element as HTMLInputElement).type : '';
    const key = `${element.namespaceURI} ${element.localName} ${type}`;
    let values = defaults.get(key);
    if (!values) {
      const { body, defaultView } = plainPage.contentDocument!;
      const plain = body.ownerDocument.createElementNS(element.namespaceURI, element.localName);
      if (type) plain.setAttribute('type', type);
      body.append(plain);
      values = valuesOf(defaultView!.getComputedStyle(plain));
      plain.remove();
      defaults.set(key, values);
    }
    return values;
  };
  /** The styles that are not the tag's own, as the browser writes them. */
  const styleIn = (kept: Kept): Record<string, string> => {
    if (kept.style) return kept.style;
    const values = valuesOf(styleOf(kept.element));
    const usual = defaultsOf(kept.element);
    const isTold = ([name, value]: [string, string]): boolean => {
      if (!value || value === usual[name]) return false;
      // Both follow the text's colour when nothing of them is drawn.
      if (name === 'borderColor') return values.borderWidth !== '0px';
      if (name === 'outline') return !/\bnone\b/.test(value);
      // Every item of a flex box or a grid has it.
      if (name === 'minWidth' || name === 'minHeight') return value !== 'auto';
      // Of a placed element the browser tells the sides nobody set, too.
      if (/^(top|right|bottom|left)$/.test(name)) {
        return kept.element.computedStyleMap().get(name)?.toString() !== 'auto';
      }
      // A marker given as a string is text.
      return !(name === 'listStyleType' && /["']/.test(value));
    };
    kept.style = Object.fromEntries(Object.entries(values).filter(isTold));
    return kept.style;
  };

  const paint = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  /** The website reads colours as rgb() with commas; the browser keeps oklch() and its like. */
  const asRgb = (color: string): string => {
    // Painted without its alpha: a see-through pixel keeps the colour only roughly.
    const [solid, alpha] = color.slice(0, -1).split(' / ');
    paint.fillStyle = `${solid})`;
    paint.fillRect(0, 0, 1, 1);
    const [red, green, blue] = paint.getImageData(0, 0, 1, 1).data;
    return alpha === undefined
      ? `rgb(${red}, ${green}, ${blue})`
      : `rgba(${red}, ${green}, ${blue}, ${Number((parseFloat(alpha) || 0).toFixed(3))})`;
  };
  const written = (value: string): string | number => {
    if (/^-?[\d.]+(e[+-]?\d+)?(px)?$/.test(value)) return Number(parseFloat(value).toFixed(2));
    return (
      value
        // The name of a custom property, as in a transition.
        .replace(/(?<![\w-])--[^\s,()[\]]+/g, '--...')
        .replace(/url\((?:"(?:[^"\\]|\\.)*"|[^)]*)\)/g, 'url(...)')
        .replace(/\b(?:color|hwb|lab|lch|oklab|oklch)\((?:[^()]|\([^()]*\))*\)/g, asRgb)
    );
  };

  /** Leaves out each wrapper that only stands around one element of the same box. */
  const mergeIn = (parent: Kept): void => {
    const isPlain = (kept: Kept): boolean =>
      Object.entries(styleIn(kept)).every(
        ([name, value]) => INHERITED.includes(name) && styleIn(parent)[name] === value
      );
    const isSameBox = (a: Kept, b: Kept): boolean =>
      JSON.stringify(pixelsOf(a.box)) === JSON.stringify(pixelsOf(b.box));
    parent.children = parent.children.map((child) => {
      let kept = child;
      while (kept.children.length === 1 && isSameBox(kept, kept.children[0]) && isPlain(kept)) {
        [kept] = kept.children;
      }
      return kept;
    });
    parent.children.forEach(mergeIn);
  };
  /** From the root down, level by level. */
  const levelled = (root: Kept): Kept[] => {
    const all = [root];
    for (const kept of all) for (const child of kept.children) all.push(child);
    return all;
  };

  // The website reads 0 as nothing selected.
  let nextId = 1;
  const nodeOf = (kept: Kept, isLeftIn: (kept: Kept) => boolean): InspectorNode => {
    const id = nextId++;
    const style = Object.fromEntries(
      Object.entries(styleIn(kept)).map(([name, value]) => [name, written(value)])
    );
    const children = kept.children.filter(isLeftIn).map((child) => nodeOf(child, isLeftIn));
    return {
      id,
      className: kept.element.localName,
      isVisible: true,
      ...pixelsOf(kept.box),
      adjustedWidth: Math.round(kept.box.right - kept.box.left),
      adjustedHeight: Math.round(kept.box.bottom - kept.box.top),
      ...(Object.keys(style).length > 0 && { properties: { style } }),
      ...(children.length > 0 && { children }),
    };
  };

  return asPictured(() => {
    const all = { left: 0, top: 0, right: picture.width / scale, bottom: picture.height / scale };
    const corner = picture.fullPage
      ? { ...pageCorner, x: window.scrollX, y: window.scrollY }
      : pageCorner;
    refreshStyles(document);
    const children = collect(document.body, corner, cutOnlyBy(all));
    const root: Kept = { element: document.documentElement, box: all, children, layer: 0 };

    document.documentElement.append(plainPage);
    try {
      // Without a doctype, as an empty frame is, a field and a list look otherwise.
      if (document.compatMode === 'CSS1Compat') {
        try {
          plainPage.contentDocument!.write('<!doctype html><body>');
          plainPage.contentDocument!.close();
        } catch {
          // A page that asks for Trusted Types refuses this: a few defaults may then be told as set.
        }
      }
      if (levelled(root).length > MOST_NODES) mergeIn(root);
      // The first screen's go first, each with what holds it: a long page does not push them out.
      const nodes = levelled(root);
      const first = new Set<Kept>();
      for (const kept of [...nodes].reverse()) {
        const isOnFirst = kept.box.top < window.innerHeight;
        if (isOnFirst || kept.children.some((child) => first.has(child))) first.add(kept);
      }
      const below = nodes.filter((kept) => !first.has(kept));
      const inOrder = [...nodes.filter((kept) => first.has(kept)), ...below];
      const leftIn = new Set(inOrder.slice(0, MOST_NODES));
      const viewHierarchy = nodeOf(root, (kept) => leftIn.has(kept));
      return { viewHierarchy, density: scale, fontScale: 1 };
    } finally {
      plainPage.remove();
    }
  });
}
