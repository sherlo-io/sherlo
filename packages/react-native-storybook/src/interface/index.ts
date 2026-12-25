/**
 * The types of the SDK's public entry (src/index.ts), and the words for each of its calls. It holds
 * types only and imports nothing.
 */

export type ModuleExports = Record<PropertyKey, unknown>;

// Receives the real module and returns the exports to serve in its place.
// Called at most once per activation; the result is cached for that activation.
export type MockFactory<T extends ModuleExports = ModuleExports> = (original: T) => DeepPartial<T>;

export type MockDefinition<T extends ModuleExports = ModuleExports> =
  | DeepPartial<T>
  | MockFactory<T>;

// What a fake of `T` may name: any part of `T`, at any depth, and nothing `T` does not have. A
// function or class may be named whole or by its own parts (its statics); an array whole.
export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends (...args: never[]) => unknown
    ? T | ({ [K in keyof T]?: DeepPartial<T[K]> } & object)
    : T extends object
      ? { [K in keyof T]?: DeepPartial<T[K]> }
      : T;

// Module specifier -> mock definition, installed atomically for one story activation.
export type MockSet = Record<string, MockDefinition>;

/** The methods a rule may name. A matcher that names none matches whatever method was used. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

/**
 * Which requests a rule answers. Every field a matcher names has to match; a matcher that names
 * nothing matches every request.
 *
 * `url` is either the exact address, an address ending in `*` - which matches every address
 * starting with what comes before it - or a regular expression tested against the address.
 * `operationName` matches a GraphQL request by the `operationName` field of its JSON body.
 */
export interface RequestMatcher {
  method?: HttpMethod;
  url?: string | RegExp;
  operationName?: string;
}

/**
 * What a matching request is answered with. `status` defaults to 200, and a `body` that is not
 * already text is sent as JSON with the content type to say so.
 */
export interface RequestAnswer<Body = unknown> {
  status?: number;
  headers?: Record<string, string>;
  body?: Body;
  /** How long to wait before answering - a slow server, told as a number. */
  delayMs?: number;
  /**
   * The body as bytes, base64-encoded, so a picture can be answered. Only a request that native
   * code makes itself gets it, such as an image view's own loader or a file download. fetch and
   * XMLHttpRequest answer with `body`.
   */
  bodyBase64?: string;
}

/** One matcher and the answer it gives. */
export interface NetworkRule {
  matcher: RequestMatcher;
  answer: RequestAnswer;
}

/** Which WebSockets a socket rule answers: `url` is matched the way a request's address is. */
export interface SocketMatcher {
  url?: string | RegExp;
}

/**
 * What a matching WebSocket gets. Neither ever reaches the network.
 *
 * - `'pending'`: the socket stays CONNECTING for good and fires nothing - a server that never
 *   answers. A client waiting to connect simply waits; nothing retries.
 * - `'refuse'`: the socket never opens. On the next tick it fires a `close` with code 1008
 *   (SOCKET_REFUSED_CODE), the same on every boot.
 */
export type SocketAnswer = 'pending' | 'refuse';

/**
 * One socket matcher and the answer it gives. `declaredAt` is the call-stack line of the
 * `mockRequest.socket` call, so a refusal by this fake can say where the fake is.
 */
export interface SocketRule {
  matcher: SocketMatcher;
  answer: SocketAnswer;
  declaredAt?: string;
}

/**
 * One network mock a story hands over: a rule to add, a socket rule to add, or the story's word
 * that a request no rule matches may reach the real network instead of being refused.
 */
export type NetworkMockDeclaration =
  | {
      /** @internal */
      kind: 'network';
      /** @internal */
      rule: NetworkRule;
    }
  | {
      /** @internal */
      kind: 'network';
      /** @internal */
      socket: SocketRule;
    }
  | {
      /** @internal */
      kind: 'network';
      /** @internal */
      passthrough: true;
    };

/**
 * One module mock a story hands over: the module it stands in for, and what to serve for it.
 *
 * `moduleKey` answers the name of that module. A declaration made by `mock` learns the name
 * by awaiting its own import: the bundler has redirected that import to the module's shim,
 * and the shim answers `MOCKED_MODULE_KEY` with the key it was made for. So the name is never
 * a string the story wrote, and never the importer's source text read back as one.
 *
 * `specifierAsWritten` is the module the import names, as the story file wrote it. The bundler's
 * transform of story files hands it to `mock` (metro/mockSpecifierTransformer.js), so it is as new
 * as the file. It names the module in a failure when no shim answered, and never decides which
 * mock applies.
 *
 * `keyAtDeclaration` is the key of a declaration that mocks no module and so waits for no import
 * (`mockClock`): a scene's boot installs it at once, before the app's first module, so a loop the
 * app starts on its first frame already reads the frozen clock.
 */
export interface ModuleMockDeclaration {
  /** @internal */
  kind: 'module';
  /** @internal */
  moduleKey: () => Promise<string | undefined>;
  /** @internal */
  definition: MockDefinition;
  /** @internal */
  specifierAsWritten?: string;
  /** @internal */
  keyAtDeclaration?: string;
}

/**
 * One mock a story hands over, of whichever kind: a module's exports (`mock`) or a network rule
 * (`mockRequest`). `kind` is what tells them apart everywhere both travel in one list.
 */
export type MockDeclaration = ModuleMockDeclaration | NetworkMockDeclaration;

/**
 * A story's mocks: the declarations it lists, or the older object keyed by module-name
 * strings, which stays accepted and stays untyped.
 */
export type StoryMocks = MockDeclaration[] | MockSet;

/**
 * What a scene lists to start a real library object already holding the state it needs, such as a
 * signed-in chat client. `activate` is called while the scene's mocks are active, before its first
 * render; the old values are put back when the scene's mocks are cleared.
 */
export type StartState = {
  /** @internal */
  activate: () => void;
};

export interface SherloParameters {
  /**
   * Module Mocking: the mocks this story declares, applied for the duration
   * of the story's snapshot. Each is made by `mock(() => import('...'), definition)`, which
   * names the module by its import so the definition is checked against that module's own
   * types. The import's specifier must be a string literal so the config-time Metro scan can
   * see it and emit the shim that makes the module mockable.
   *
   * The older form - an object keyed by module-specifier strings - is still accepted, and
   * stays untyped. Deny-listed modules (react, react-native, @storybook/*, @sherlo/*) cannot
   * be mocked - mock a wrapper module you own instead.
   */
  mocks?: StoryMocks;

  /**
   * Setting exclude to true skips the story during testing. This might be
   * useful if the story has animations that cannot be stabilized for testing
   * or the component behaves in less predictable ways.
   */
  exclude?: boolean;

  /**
   * Setting disableScrollCapture to true will force a single viewport snapshot of the story,
   * even if the content is scrollable. By default, Sherlo automatically captures scrollable
   * content as a stitched long screenshot.
   */
  disableScrollCapture?: boolean;

  /**
   * You can supply figmaUrl parameter with an URL to figma frame that contains
   * designs for this specific component. If supplied it can be viewed during
   * review to easily compare the implementation with designs and detect any
   * differences.
   */
  figmaUrl?: string;

  /**
   * Setting platform parameter to either android or ios tests the story only
   * for that specific platform. By default, Sherlo tests all stories on all
   * platforms specified in sherlo.config.json.
   */
  platform?: 'ios' | 'android';
}

/**
 * Mode reported by the native SherloModule.
 *
 * - `'default'` - Normal app mode. Storybook is not displayed.
 * - `'storybook'` - User activated Storybook via Dev Menu toggle or `openStorybook()`.
 * - `'testing'` - Sherlo is running automated visual tests on a simulator.
 *
 * Use `isStorybookMode` (true when `'storybook'` or `'testing'`) to decide whether
 * to render Storybook, and `isRunningVisualTests` (true only for `'testing'`) when
 * you need to disable animations or mock data during test runs.
 */
export type StorybookViewMode = 'testing' | 'default' | 'storybook';

export type ModeFlags = {
  isRunningVisualTests: boolean;
  isStorybookMode: boolean;
};

export type OpenStorybookCall = {
  /**
   * Restarts the app into Storybook.
   *
   * ```tsx
   * import { openStorybook } from '@sherlo/react-native-storybook';
   * import { Button } from 'react-native';
   *
   * export const OpenStorybook = () => <Button onPress={openStorybook} title="Open Storybook" />;
   * ```
   *
   * No options. In a build made without Storybook it shows the alert described under `SHERLO_BUILD`.
   */
  (): void;
};

export type MockCall = {
  /**
   * Replaces parts of a module while a story or scene is shown. What you do not name stays real.
   *
   * ```ts
   * // Header.stories.ts
   * import { mock } from '@sherlo/react-native-storybook';
   *
   * export const SignedIn = {
   *   parameters: {
   *     sherlo: {
   *       mocks: [mock(() => import('./whoAmI'), { whoAmI: () => 'Ada Lovelace' })],
   *     },
   *   },
   * };
   * ```
   *
   * | Argument | Default | What it is |
   * | --- | --- | --- |
   * | `importModule` | must be given | `() => import('...')` with the path written out |
   * | `definition` | must be given | The parts to replace, or `(real) => parts` |
   *
   * Mocks can be set for the whole app (`preview`), for a component (`meta`) or for a story. The closest one wins, part by part. Objects inside a module are merged the same way; a function, a class or a `(real) => parts` definition is taken whole from the closest place. The older object form, keyed by module name, still works.
   *
   * Mocks work only in a Sherlo test run and in interactive Storybook. In the normal app every mock is off. `react`, `react-native`, `@storybook/*` and `@sherlo/*` cannot be mocked.
   *
   * What goes wrong:
   *
   * - While bundling: `[Sherlo] Skipping mock key "<key>" in <file>: react, react-native, @storybook/*, and @sherlo/* cannot be mocked directly. Create a wrapper module in your own code that re-exports what you need from "<key>", then mock the wrapper's path instead.`
   * - While bundling: `[Sherlo] Skipping mock key "<key>" in <file>: it did not resolve to a real module. Check for a typo, confirm the package is installed, or write the path relative to the project root (with or without a leading "./").`
   * - The story fails: `<name> could not be mocked: its real import threw "<message>"`
   * - The story fails: `the mock of <name> did not apply: nothing in the story imported it`. Other forms of this message say that the bundler had not seen the module when it started, that another package has its own copy of it, or that the module was built before the mock was on.
   *
   * A mock for the whole app or a component that a story does not use does not fail the story.
   */
  <M>(
    importModule: () => Promise<M>,
    definition: DeepPartial<M> | ((original: M) => DeepPartial<M>)
  ): ModuleMockDeclaration;
};

export type MockRequestCall = {
  /**
   * Answers a request the screen makes, so that no server is needed.
   *
   * ```ts
   * // in a story's parameters.sherlo
   * mocks: [
   *   mockRequest(
   *     { method: 'GET', url: 'https://api.acme.shop/greeting*' },
   *     { status: 200, body: { text: 'Hello' }, delayMs: 500 }
   *   ),
   * ];
   * ```
   *
   * | Matcher | Default | What it is |
   * | --- | --- | --- |
   * | `method` | any | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD` or `OPTIONS` |
   * | `url` | any | The exact address, an address ending in `*`, or a regular expression |
   * | `operationName` | any | The GraphQL operation |
   *
   * | Answer | Default | What it is |
   * | --- | --- | --- |
   * | `status` | `200` | The status code |
   * | `headers` | none | Response headers |
   * | `body` | none | The body. Anything but text is sent as JSON with `content-type: application/json` |
   * | `delayMs` | none | Waits this long before answering |
   * | `bodyBase64` | none | Bytes for requests that native code makes, such as an image |
   *
   * When two rules match, the later one wins. A story's rules come after its component's, and those after the app's.
   *
   * What goes wrong:
   *
   * - A story that has request mocks sends a request no rule matches, and fails: `no mock rule matches <METHOD> <url>[ <operationName>]. Add a rule for it, or let it through.`
   */
  <Body = unknown>(matcher: RequestMatcher, answer: RequestAnswer<Body>): NetworkMockDeclaration;
  /**
   * Lets every request that no rule matches reach the real network, for this story only. It covers `fetch` and `XMLHttpRequest`, not sockets.
   *
   * ```ts
   * // in a story's parameters.sherlo
   * mocks: [mockRequest.passthrough()];
   * ```
   *
   * No options.
   */
  passthrough: () => NetworkMockDeclaration;
  /**
   * Holds a WebSocket waiting, or refuses it.
   *
   * ```ts
   * // in a story's parameters.sherlo
   * mocks: [mockRequest.socket({ url: 'wss://api.acme.shop/live*' }, 'pending')];
   * ```
   *
   * | Argument | Default | What it is |
   * | --- | --- | --- |
   * | `matcher.url` | any | The socket's address |
   * | `answer` | must be given | `'pending'` keeps it waiting, `'refuse'` closes it with code 1008 |
   *
   * What goes wrong:
   *
   * - A story that has request mocks opens a socket no rule matches, and fails: `no mock rule matches WS <url>. Add a rule for it.`
   */
  socket: (matcher: SocketMatcher, answer: SocketAnswer) => NetworkMockDeclaration;
};

export type MockClockCall = {
  /**
   * Freezes `new Date()` and `Date.now()` for a story or scene. A date built from a value you pass stays as it is.
   *
   * ```ts
   * // in a story's parameters.sherlo
   * mocks: [mockClock('2000-01-01T12:00:00Z')];
   * ```
   *
   * | Argument | Default | What it is |
   * | --- | --- | --- |
   * | `at` | must be given | A date string, a number of milliseconds or a `Date` |
   */
  (at: string | number | Date): ModuleMockDeclaration;
};

export type StartStateCall = {
  /**
   * Makes a real object of the app already hold some state when a scene starts. It is imported from `@sherlo/react-native-storybook`.
   *
   * ```ts
   * // in a scene
   * given: [startState(chatClient, { user: { id: 'ada' } })];
   * ```
   *
   * | Argument | Default | What it is |
   * | --- | --- | --- |
   * | `target` | must be given | The object |
   * | `fields` | must be given | Any part of it, at any depth. Other fields stay as they are |
   */
  <T extends object>(target: T, fields: DeepPartial<T>): StartState;
};
