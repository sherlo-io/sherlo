import type { StoryMocks } from './mockDeclaration';
import type {
  NetworkMockDeclaration,
  NetworkRule,
  RequestAnswer,
  RequestMatcher,
  SocketAnswer,
  SocketMatcher,
  SocketRule,
} from '../interface';

export type {
  HttpMethod,
  NetworkMockDeclaration,
  NetworkRule,
  RequestAnswer,
  RequestMatcher,
  SocketAnswer,
  SocketMatcher,
  SocketRule,
} from '../interface';

/** Every network mock one story declared, as the wrappers read them. */
export interface NetworkMocks {
  /** Asked from the last to the first: the last rule that matches a request answers it. */
  rules: NetworkRule[];
  /**
   * Whether a request no rule matches reaches the real network instead of being refused. It is
   * about fetch and XMLHttpRequest only: a WebSocket no socket rule matches is always refused.
   */
  passthrough: boolean;
  /** Asked from the last to the first: the last socket rule that matches a WebSocket's address answers it. */
  sockets: SocketRule[];
}

/** What a story that declared no network mocks at all has. */
export const NO_NETWORK_MOCKS: NetworkMocks = { rules: [], passthrough: false, sockets: [] };

export function mockRequest<Body = unknown>(
  matcher: RequestMatcher,
  answer: RequestAnswer<Body>
): NetworkMockDeclaration {
  return { kind: 'network', rule: { matcher, answer } };
}

mockRequest.passthrough = (): NetworkMockDeclaration => ({ kind: 'network', passthrough: true });

mockRequest.socket = (matcher: SocketMatcher, answer: SocketAnswer): NetworkMockDeclaration => {
  // Line 0 is "Error", line 1 this function: line 2 is whoever declared the fake.
  const declaredAt = (new Error().stack ?? '').split('\n')[2]?.trim();
  return { kind: 'network', socket: { matcher, answer, ...(declaredAt && { declaredAt }) } };
};

/** The network mocks among `mocks`, in the order declared: when two match, the last one answers. */
export function networkMocksOf(mocks: StoryMocks): NetworkMocks {
  if (!Array.isArray(mocks)) return NO_NETWORK_MOCKS;

  const rules: NetworkRule[] = [];
  const sockets: SocketRule[] = [];
  let passthrough = false;

  mocks.forEach((declaration) => {
    if (declaration.kind !== 'network') return;
    if ('passthrough' in declaration) passthrough = true;
    else if ('socket' in declaration) sockets.push(declaration.socket);
    else rules.push(declaration.rule);
  });

  return { rules, passthrough, sockets };
}
