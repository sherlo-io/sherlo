import {
  NetworkMocks,
  NetworkRule,
  NO_NETWORK_MOCKS,
  RequestAnswer,
  RequestMatcher,
  SocketAnswer,
  SocketRule,
} from "./networkDeclaration";
import { bodyExcerptOf, operationNameOf } from "./networkRequestText";
import { graphqlOperationOf } from "./graphqlQueryText";
import { graphqlAnswerFindings } from "./graphqlAnswerCheck";
import type { AnswerFinding, UnansweredRequest } from "../sealedCore/seam";
import { providerFirstRenderedAt } from "../appMetadata";
import type { NativeBlockRule, RefusedRequest } from "./refusedRequest";

/**
 * THE RULES IN EFFECT, AND WHAT THEY SAY ABOUT ONE REQUEST.
 *
 * The fetch wrapper and the XMLHttpRequest wrapper both come here and nowhere else: they read the
 * rules through `answerFor` on EVERY request rather than holding a copy from the moment they were
 * installed, which is why switching stories replaces the rules without reinstalling anything.
 *
 * Nothing here knows about stories - only about the rules that are in effect.
 */

/** What a request no rule matches is refused with, in a story that did not ask for passthrough. */
export class UnmockedRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnmockedRequestError";
  }
}

/** One request, as much of it as a rule can be about. */
export interface MockedRequest {
  /** Upper case, so a matcher's method may be written either way. */
  method: string;
  url: string;
  /** The request body when it is text, which is what a GraphQL operation name is read from. */
  body?: string;
  /** The content-type header the request was sent with, when it set one. */
  contentType?: string;
}

/** What the rules in effect say about one request. */
export type Verdict =
  | { kind: "answer"; answer: RequestAnswer }
  | { kind: "passthrough" }
  | { kind: "held" }
  | { kind: "refusal"; refusal: UnmockedRequestError };

/** How a refusal is told to whoever is keeping the story's record. */
export type RecordRefusal = (refusal: UnmockedRequestError) => void;

/**
 * What becomes of a WebSocket the app opens:
 * - 'untouched': no story's mocks are in effect; it is the app's own socket, listed nowhere.
 * - 'listed': a capture's story that declared no network mock; it reaches the network, listed.
 * - 'held': a story declared network mocks; a socket rule answers it, or it is refused.
 */
export type SocketPolicy = "untouched" | "listed" | "held";

/** What a WebSocket being opened gets. */
export type SocketVerdict =
  | { kind: "answer"; answer: SocketAnswer }
  | { kind: "real" }
  | { kind: "refusal"; refusal: UnmockedRequestError };

let mocksInEffect: NetworkMocks = NO_NETWORK_MOCKS;
let socketPolicy: SocketPolicy = "untouched";
let recordRefusal: RecordRefusal = () => {};

// A discover launch: a request no rule names waits forever, so every request the app makes is listed.
let discover = false;

// Every request no rule answered since the rules in effect were put in, in the order made. The
// story's error keeps only the last refusal; this keeps them all, and the ones let through too.
let unanswered: RefusedRequest[] = [];

// The requests fetch or XMLHttpRequest let through that native code may tell of again, by method and
// address: each is listed once, by JavaScript, so the first native tell of one is not listed.
// Each is forgotten after ECHO_WINDOW_MS, so a tell native code never made (iOS drops one after a
// second) cannot swallow a later real request to the same address.
const ECHO_WINDOW_MS = 2000;
let expectedNativeEchoes = new Map<string, number>();

// True only while fetch hands a request it let through to the real fetch, which runs over
// XMLHttpRequest and sends it before the call returns: that XMLHttpRequest is fetch's own.
let fetchIsLettingThrough = false;

// What the GraphQL answer check found in the answers the rules in effect gave (./graphqlAnswerCheck).
let answerCheckFindings: AnswerFinding[] = [];

// The rules in effect that answered at least one request or socket since they were put in.
let matchedRules = new Set<NetworkRule | SocketRule>();

/** Turn discover mode on or off; it outlasts the rules put in. */
export function setDiscover(on: boolean): void {
  discover = on;
}

/** Put `mocks` in effect, replacing whatever was in effect before. */
export function setNetworkMocks(
  mocks: NetworkMocks,
  recordTheRefusal: RecordRefusal,
  policyForSockets: SocketPolicy = "untouched",
): void {
  mocksInEffect = mocks;
  socketPolicy = policyForSockets;
  recordRefusal = recordTheRefusal;
  unanswered = [];
  expectedNativeEchoes = new Map();
  answerCheckFindings = [];
  matchedRules = new Set();
}

/**
 * What the rules in effect say about a WebSocket opened to `url`. A socket no rule matches is
 * listed as method "WS" with its address and nothing it would carry (its messages hold tokens and
 * personal data), and in a story with network mocks it is refused like an unmatched request -
 * `passthrough` lets requests through, never a socket.
 */
export function socketVerdictFor(url: string): SocketVerdict {
  if (socketPolicy === "untouched") return { kind: "real" };

  const rule = mocksInEffect.sockets.findLast(
    (candidate) => candidate.matcher.url === undefined || urlMatches(candidate.matcher.url, url),
  );
  if (rule) {
    matchedRules.add(rule);
    if (rule.answer === "refuse") {
      unanswered.push({
        method: "WS",
        url,
        ...refusalMarks("fake-refused"),
        fakeAt: rule.declaredAt ?? "unknown",
      });
    }
    return { kind: "answer", answer: rule.answer };
  }

  if (socketPolicy === "listed") {
    unanswered.push({ method: "WS", url });
    return { kind: "real" };
  }
  unanswered.push({ method: "WS", url, ...refusalMarks("no-fake-matched") });

  const refusal = new UnmockedRequestError(`no mock rule matches WS ${url}. Add a rule for it.`);
  recordRefusal(refusal);
  return { kind: "refusal", refusal };
}

/** Every request no rule answered under the rules in effect, in the order made. */
export function unansweredRequests(): RefusedRequest[] {
  return unanswered.map((request) => ({ ...request }));
}

/** What the faked GraphQL answers given under the rules in effect lack, in the order given. */
export function answerFindings(): AnswerFinding[] {
  return answerCheckFindings.map((finding) => ({ ...finding }));
}

/** How many request rules and socket rules are in effect: the proof that a story's rules went in. */
export function rulesInEffect(): { requests: number; sockets: number } {
  return { requests: mocksInEffect.rules.length, sockets: mocksInEffect.sockets.length };
}

/** The rules in effect that no request or socket matched, each told by what it matches. */
export function unmatchedRules(): string[] {
  return [
    ...mocksInEffect.rules
      .filter((rule) => !matchedRules.has(rule))
      .map(({ matcher: { method, url, operationName } }) =>
        requestWords(method ?? "ANY", url === undefined ? "*" : String(url), operationName),
      ),
    ...mocksInEffect.sockets
      .filter((rule) => !matchedRules.has(rule))
      .map(({ matcher: { url } }) => `WS ${url === undefined ? "*" : String(url)}`),
  ];
}

/** What the rules in effect say about `request` - and, when they refuse it, who is told. */
export function answerFor(request: MockedRequest): Verdict {
  // The last rule that matches answers, so a later fake wins over an earlier one.
  const rule = mocksInEffect.rules.findLast((candidate) => matches(candidate, request));
  if (rule) {
    matchedRules.add(rule);
    // A request the app polls is answered again and again: each finding is kept once.
    graphqlAnswerFindings(request.url, request.body, rule.answer.body)
      .filter((found) => !answerCheckFindings.some((kept) => sameFinding(kept, found)))
      .forEach((found) => answerCheckFindings.push(found));
    return { kind: "answer", answer: rule.answer };
  }

  const verdict = verdictForUnanswered(request);
  // Let through, it reaches native code, which tells JavaScript of it again: that echo is dropped.
  if (verdict.kind === "passthrough") {
    expectedNativeEchoes.set(echoKeyOf(request), Date.now() + ECHO_WINDOW_MS);
  }
  return verdict;
}

/**
 * A request native code met that no rule matches, recorded as `verdictForUnanswered` does - unless
 * it is the echo of one fetch or XMLHttpRequest let through and so already listed.
 */
export function verdictForNativeUnanswered(
  request: MockedRequest,
  blockedBy?: NativeBlockRule,
): Verdict | undefined {
  // Native code that blocked it itself says so: it is refused and listed whatever the story lets through.
  if (blockedBy) return verdictForUnanswered(request, true, blockedBy);
  const key = echoKeyOf(request);
  const expiresAt = expectedNativeEchoes.get(key);
  expectedNativeEchoes.delete(key);
  if (expiresAt !== undefined && expiresAt >= Date.now()) return undefined;
  return verdictForUnanswered(request, true);
}

/**
 * Run the real fetch for a request fetch let through. The XMLHttpRequest it sends is not listed
 * again (`sentByFetch`): React Native's fetch opens and sends it before the call returns, so no
 * timing is involved.
 */
export function letThroughByFetch<T>(callRealFetch: () => T): T {
  fetchIsLettingThrough = true;
  try {
    return callRealFetch();
  } finally {
    fetchIsLettingThrough = false;
  }
}

/** Whether the XMLHttpRequest being sent now is the one a let-through fetch runs over. */
export function sentByFetch(): boolean {
  return fetchIsLettingThrough;
}

/** Method and address as native code tells them: no fragment, and a bare host ends in a slash. */
function echoKeyOf({ method, url }: MockedRequest): string {
  const withoutFragment = url.replace(/#.*$/, "");
  return `${method} ${withoutFragment.replace(/^(https?:\/\/[^/?]+)(?=\?|$)/i, "$1/")}`;
}

/**
 * A request no rule answers: listed among the unanswered, then let through, held or refused as the
 * rules in effect say - a refusal told to whoever keeps the story's record. fetch and XMLHttpRequest
 * reach it through `answerFor`; a request native code met and decided itself is recorded by it too.
 */
export function verdictForUnanswered(
  request: MockedRequest,
  fromNative = false,
  blockedBy?: NativeBlockRule,
): Verdict {
  const unmatched = blockedBy ? "refusal" : unmatchedRequestVerdict();
  // A request native code met has no JavaScript stack to keep.
  unanswered.push({
    ...recordOf(request),
    ...(unmatched === "refusal" && refusalMarks(blockedBy ?? "no-fake-matched", !fromNative)),
  });
  if (unmatched !== "refusal") return { kind: unmatched };

  const refusal = new UnmockedRequestError(
    `no mock rule matches ${requestWords(request.method, request.url, operationNameOf(request.body))}. Add a rule for it, or let it through.`,
  );
  recordRefusal(refusal);
  return { kind: "refusal", refusal };
}

/** What a request no rule in effect matches gets: let through, held for good, or refused. */
export function unmatchedRequestVerdict(): "passthrough" | "held" | "refusal" {
  if (mocksInEffect.passthrough) return "passthrough";
  if (discover) return "held";
  return "refusal";
}

/** The answer's status, which is 200 unless the rule said otherwise. */
export function statusOf(answer: RequestAnswer): number {
  return answer.status ?? 200;
}

/**
 * The answer's body as the text a response carries, and the headers that go with it. A body that
 * is not already text is sent as JSON and says so, unless the rule named a content type itself.
 */
export function bodyOf(answer: RequestAnswer): { text: string; headers: Record<string, string> } {
  const declaredHeaders = { ...answer.headers };

  if (answer.body === undefined) return { text: "", headers: declaredHeaders };
  if (typeof answer.body === "string") return { text: answer.body, headers: declaredHeaders };

  return {
    text: JSON.stringify(answer.body),
    headers: { "content-type": "application/json", ...declaredHeaders },
  };
}

/** Wait `ms` (or simply reach the next tick, which is what a request never answered on the spot does). */
export function delay(ms = 0): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function matches(rule: NetworkRule, request: MockedRequest): boolean {
  const { method, url, operationName }: RequestMatcher = rule.matcher;

  if (method !== undefined && method.toUpperCase() !== request.method) return false;
  if (url !== undefined && !urlMatches(url, request.url)) return false;
  if (operationName !== undefined && operationNameOf(request.body) !== operationName) return false;

  return true;
}

function urlMatches(pattern: string | RegExp, url: string): boolean {
  if (pattern instanceof RegExp) return pattern.test(url);
  const prefix = urlPrefixOf(pattern);
  if (prefix !== undefined) return url.startsWith(prefix);
  return url === pattern;
}

/** The start every matching address shares when `pattern` ends in `*`; undefined for an exact address. */
export function urlPrefixOf(pattern: string): string | undefined {
  return pattern.endsWith("*") ? pattern.slice(0, -1) : undefined;
}

/** A request told by method, address and, when it has one, GraphQL operation: how a rule and a refusal name it. */
function requestWords(method: string, url: string, operationName: string | undefined): string {
  return [method, url, operationName].filter((part) => part !== undefined).join(" ");
}

function sameFinding(kept: AnswerFinding, found: AnswerFinding): boolean {
  return kept.kind === found.kind && kept.operation === found.operation && kept.path === found.path;
}

/** How many lines of the call stack a refusal keeps. */
const STACK_LINES = 20;

/** What a refusal says beyond its address: whose it is, which rule refused it, and where from. */
function refusalMarks(
  rule: NonNullable<RefusedRequest["rule"]>,
  withStack = true,
): Pick<RefusedRequest, "scope" | "rule" | "stack"> {
  const stack = withStack
    ? (new Error().stack ?? "").split("\n").slice(1, STACK_LINES).join("\n")
    : "";
  return {
    scope: providerFirstRenderedAt() === undefined ? "background" : "screen",
    rule,
    ...(stack !== "" && { stack }),
  };
}

/** The request as the record keeps it: the fields it has, and no field it lacks. */
function recordOf(request: MockedRequest): UnansweredRequest {
  const operation = graphqlOperationOf(request.url, request.body);
  const bodyExcerpt = bodyExcerptOf(request.contentType, request.body);

  return {
    method: request.method,
    url: request.url,
    ...(request.contentType !== undefined && { contentType: request.contentType }),
    ...(operation !== undefined && { operation }),
    ...(bodyExcerpt !== undefined && { bodyExcerpt }),
  };
}
