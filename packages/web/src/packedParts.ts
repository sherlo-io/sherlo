// A scene's given parts as JSON holds them. Only the address a rule matches can be more than JSON:
// a regular expression, told as `{ "$regex": source, "flags": flags }`.
import type { Declaration } from '../mocking-engine/core.js';
import { isServer, type GivenPart, type ServerPart, type StoragePart } from './scenes.js';

/** What a page starts from; the servers of a scene run before it. */
export type PagePart = Declaration | StoragePart;

type Matcher = { url?: unknown };

/** The part with the address its rule matches told another way; itself when it matches none. */
function withUrl(part: PagePart, change: (url: unknown) => unknown): PagePart {
  if (part.kind !== 'request' && part.kind !== 'socket') return part;
  const rule = part.rule as { matcher?: Matcher };
  if (rule.matcher?.url === undefined) return part;
  const matcher = { ...rule.matcher, url: change(rule.matcher.url) };
  return { ...part, rule: { ...rule, matcher } } as PagePart;
}

/** Asked by its tag: a scenes file may run with a RegExp of its own. */
const isRegExp = (url: unknown): url is RegExp =>
  Object.prototype.toString.call(url) === '[object RegExp]';

export const packPart = (part: PagePart): PagePart =>
  withUrl(part, (url) => (isRegExp(url) ? { $regex: url.source, flags: url.flags } : url));

export const unpackPart = (part: PagePart): PagePart =>
  withUrl(part, (url) => {
    if (typeof url === 'string' || isRegExp(url)) return url;
    const { $regex, flags } = url as { $regex: string; flags: string };
    return new RegExp($regex, flags);
  });

const isPagePart = (part: GivenPart): part is PagePart => !isServer(part);

export const splitServers = (
  parts: GivenPart[]
): { servers: ServerPart[]; pageParts: PagePart[] } => ({
  servers: parts.filter(isServer),
  pageParts: parts.filter(isPagePart),
});

const isStorage = (part: PagePart): part is StoragePart => part.kind === 'storage';

/** The mocks of a page, and the one storage its storage parts come to: a later value wins. */
export function splitStorage(parts: PagePart[]): {
  declarations: Declaration[];
  storage: Omit<StoragePart, 'kind'>;
} {
  const storages = parts.filter(isStorage);
  return {
    declarations: parts.filter((part): part is Declaration => !isStorage(part)),
    storage: {
      local: Object.assign({}, ...storages.map((part) => part.local)),
      session: Object.assign({}, ...storages.map((part) => part.session)),
      // The browser itself keeps the last of two cookies with one name and path.
      cookies: storages.flatMap((part) => part.cookies),
    },
  };
}

export const letsRequestsOut = (part: PagePart): boolean =>
  part.kind === 'request' && 'passthrough' in (part.rule as object);
