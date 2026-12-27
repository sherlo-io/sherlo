/**
 * The requests a story fakes: which fake answers, what becomes of a request none names, and when
 * the app's own fetch and XMLHttpRequest are left alone.
 */
import { __resetPhone, __setPhone } from "../../__tests__/__mocks__/react-native";
import type { HttpMethod, StoryMocks } from "..";

const BASE = "https://mocking.sherlo.invalid";
const STORY_ID = "mocking-network--default";

/** The phone's XMLHttpRequest: keeps what was really sent, and ends only when a test says. */
class PhoneXhr {
  static sent: Array<{ method: string; url: string }> = [];

  readyState = 0;
  status = 0;
  responseText = "";
  onreadystatechange: (() => void) | null = null;
  onloadend: (() => void) | null = null;
  loadEnded: Array<() => void> = [];

  private opened = { method: "GET", url: "" };

  open(method: string, url: string): void {
    this.opened = { method, url };
  }

  setRequestHeader(): void {}

  addEventListener(type: string, listener: () => void): void {
    if (type === "loadend") this.loadEnded.push(listener);
  }

  send(): void {
    PhoneXhr.sent.push(this.opened);
  }
}

const globals = globalThis as unknown as {
  fetch: typeof fetch;
  XMLHttpRequest?: typeof PhoneXhr;
};
const realFetch = globals.fetch;
const network = vi.fn(async () => new Response("from the network"));

beforeEach(() => {
  // React Native's own flag, which a development app has on.
  vi.stubGlobal("__DEV__", true);
  globals.fetch = network;
  globals.XMLHttpRequest = PhoneXhr;
  PhoneXhr.sent = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  network.mockClear();
  globals.fetch = realFetch;
  delete globals.XMLHttpRequest;
  __resetPhone();
});

async function appStarting(mode: "testing" | "storybook" | "default" = "testing") {
  __setPhone({ constants: { mode }, methods: { getViewVisibility: async () => "{}" } });
  vi.resetModules();
  const mocking = await import("..");
  const { activateMocksForStory, activateSceneMocks } = await import("../../storyMocks");
  const { readStoryError } = await import("../../storyErrors");
  const { awaitReady } = await import("../../storyReady");
  const { startStorybookHolding } = await import("../../__tests__/mocking/storybookHolding");

  /** Show the only story there is, with what the project, its file and the story itself declare. */
  async function showStory(levels: {
    project?: StoryMocks;
    file?: StoryMocks;
    story?: StoryMocks;
  }): Promise<void> {
    const declaring = (mocks?: StoryMocks) => (mocks ? { parameters: { sherlo: { mocks } } } : {});
    startStorybookHolding(
      [
        {
          importPath: "./src/Network.stories.tsx",
          title: "Mocking/Network",
          fileExports: {
            default: { title: "Mocking/Network", ...declaring(levels.file) },
            Default: declaring(levels.story),
          },
          stories: [{ id: STORY_ID, name: "Default" }],
        },
      ],
      levels.project,
    );
    await activateMocksForStory(STORY_ID);
  }

  return { ...mocking, activateSceneMocks, readStoryError, awaitReady, showStory };
}

async function textOf(url: string, init?: RequestInit): Promise<string> {
  return (await fetch(url, init)).text();
}

function graphql(body: unknown): RequestInit {
  return { method: "POST", body: JSON.stringify(body) };
}

/** One request through XMLHttpRequest, resolved once it ends. */
function xhrOf(method: string, url: string): Promise<PhoneXhr & { states: number[] }> {
  const xhr = new globals.XMLHttpRequest!() as PhoneXhr & { states: number[] };
  xhr.states = [];
  return new Promise((resolve) => {
    xhr.onreadystatechange = () => xhr.states.push(xhr.readyState);
    xhr.onloadend = () => resolve(xhr);
    xhr.open(method, url);
    xhr.send();
  });
}

it("which fake answers a request", async () => {
  const app = await appStarting();
  const fake = app.mockRequest;
  await app.showStory({
    project: [
      fake({ url: `${BASE}/orders` }, { body: "the project orders" }),
      fake({ url: `${BASE}/settings` }, { body: "the project settings" }),
    ],
    file: [
      fake({ url: `${BASE}/orders` }, { body: "the file orders" }),
      fake({ url: `${BASE}/profile` }, { body: { name: "Ada" } }),
    ],
    story: [
      fake(
        { url: `${BASE}/orders` },
        { status: 201, headers: { "x-sherlo": "from the fake" }, body: "one order", delayMs: 50 },
      ),
      // In small letters, as a story written in JavaScript may have it.
      fake({ method: "post" as string as HttpMethod, url: `${BASE}/cart` }, { body: "placed" }),
      fake({ method: "GET", url: `${BASE}/items/*` }, { body: "one item" }),
      fake({ url: /\/search\?q=/ }, { body: "found" }),
      fake({ operationName: "Orders" }, { body: { data: { orders: [] } } }),
      fake({ url: `${BASE}/later` }, { body: "the earlier fake" }),
      fake({ url: `${BASE}/lat*` }, { body: "the later fake" }),
    ],
  });

  vi.useFakeTimers();
  let answered: Response | undefined;
  void fetch(`${BASE}/orders`).then((response) => (answered = response));
  await vi.advanceTimersByTimeAsync(49);
  expect(answered).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  expect(answered!.status).toBe(201);
  expect(answered!.headers.get("x-sherlo")).toBe("from the fake");
  await expect(answered!.text()).resolves.toBe("one order");

  const profile = await fetch(`${BASE}/profile`);
  expect(profile.status).toBe(200);
  expect(profile.headers.get("content-type")).toBe("application/json");
  await expect(profile.json()).resolves.toEqual({ name: "Ada" });

  await expect(textOf(`${BASE}/settings`)).resolves.toBe("the project settings");
  await expect(textOf(`${BASE}/cart`, { method: "POST" })).resolves.toBe("placed");
  await expect(textOf(`${BASE}/items/7`)).resolves.toBe("one item");
  await expect(textOf(`${BASE}/search?q=shoes`)).resolves.toBe("found");
  await expect(textOf(`${BASE}/later`)).resolves.toBe("the later fake");
  await expect(
    textOf(`${BASE}/graphql`, graphql({ operationName: "Orders", query: "query Orders { id }" })),
  ).resolves.toBe('{"data":{"orders":[]}}');

  // XMLHttpRequest is answered by the same fakes, the way a real request is delivered.
  const xhr = await xhrOf("GET", `${BASE}/items/8`);
  expect(xhr.states).toEqual([2, 3, 4]);
  expect(xhr.status).toBe(200);
  expect(xhr.responseText).toBe("one item");
  expect(PhoneXhr.sent).toEqual([]);
  expect(network).not.toHaveBeenCalled();

  app.activateSceneMocks(
    "scene",
    [
      { mocks: [fake({ url: `${BASE}/orders` }, { body: "the shared orders" })], origin: "shared" },
      {
        mocks: [fake({ url: `${BASE}/orders` }, { body: "the scene orders" })],
        origin: "scene file",
      },
    ],
    __filename,
  );
  await expect(textOf(`${BASE}/orders`)).resolves.toBe("the scene orders");
});

it("an unmatched request is refused by name, or held while discovering", async () => {
  const app = await appStarting();
  const story = [
    app.mockRequest({ operationName: "Me" }, { body: "me" }),
    app.mockRequest({ method: "POST", url: `${BASE}/profile` }, { body: "the profile" }),
  ];
  await app.showStory({ story });
  const refusalOf = (request: Promise<unknown>) =>
    request.then(
      () => "answered",
      (error: Error) => error,
    );
  const line = (words: string) =>
    `no mock rule matches ${words}. Add a rule for it, or let it through.`;

  const refused = await refusalOf(fetch(`${BASE}/profile`));
  expect(refused).toBeInstanceOf(app.UnmockedRequestError);
  expect(refused).toMatchObject({
    name: "UnmockedRequestError",
    message: line(`GET ${BASE}/profile`),
  });
  // Recorded as the story's error, which is what a capture and a test run report.
  expect(app.readStoryError(STORY_ID)).toMatchObject({
    name: "UnmockedRequestError",
    message: line(`GET ${BASE}/profile`),
  });

  await expect(
    refusalOf(fetch(`${BASE}/graphql`, graphql({ operationName: "Orders", query: "{ id }" }))),
  ).resolves.toMatchObject({ message: line(`POST ${BASE}/graphql Orders`) });

  // A fake that names an operation reads it from a request body only: a GET carrying it in its
  // address, and a batch, are refused, and listed by the operations they name.
  const got = `${BASE}/graphql?operationName=Me`;
  await expect(refusalOf(fetch(got))).resolves.toMatchObject({ message: line(`GET ${got}`) });
  await refusalOf(
    fetch(
      `${BASE}/graphql`,
      graphql([{ operationName: "Me", query: "{ id }" }, { query: "query FromText { id }" }]),
    ),
  );
  expect(app.unansweredRequests().map((request) => request.operation)).toEqual([
    undefined,
    "Orders",
    "Me",
    "Me, FromText",
  ]);

  const xhr = await xhrOf("GET", `${BASE}/orders`);
  expect([xhr.status, xhr.responseText]).toEqual([0, ""]);
  expect(app.readStoryError(STORY_ID)?.message).toBe(line(`GET ${BASE}/orders`));
  expect(PhoneXhr.sent).toEqual([]);
  expect(network).not.toHaveBeenCalled();

  const discovering = await appStarting();
  discovering.setDiscover(true);
  await discovering.showStory({
    story: [discovering.mockRequest({ url: `${BASE}/profile` }, { body: "the profile" })],
  });
  vi.useFakeTimers();
  let outcome = "held";
  void fetch(`${BASE}/orders`).then(
    () => (outcome = "answered"),
    () => (outcome = "refused"),
  );
  await vi.advanceTimersByTimeAsync(60_000);

  expect(outcome).toBe("held");
  expect(discovering.unansweredRequests()).toEqual([{ method: "GET", url: `${BASE}/orders` }]);
  expect(discovering.readStoryError(STORY_ID)).toBeUndefined();
});

it("listed addresses and the bundler's own requests go out", async () => {
  const app = await appStarting();
  await app.showStory({
    story: [
      app.mockRequest({ url: `${BASE}/orders` }, { body: "the fake" }),
      app.mockRequest.passthrough(),
    ],
  });

  await expect(textOf(`${BASE}/orders`)).resolves.toBe("the fake");
  await expect(textOf(`${BASE}/flags`)).resolves.toBe("from the network");
  const xhr = new globals.XMLHttpRequest!();
  xhr.open("GET", `${BASE}/flags`);
  xhr.send();
  expect(PhoneXhr.sent).toEqual([{ method: "GET", url: `${BASE}/flags` }]);

  // Sherlo's own calls to its bundler are no request of the screen: no fake is about them.
  await expect(app.sherloFetch(`${BASE}/orders`).then((response) => response.text())).resolves.toBe(
    "from the network",
  );
  expect(network).toHaveBeenCalledTimes(2);
  expect(app.readStoryError(STORY_ID)).toBeUndefined();
});

it("with no rules, after clearing and in an ordinary app the network is untouched", async () => {
  const app = await appStarting();
  const fakes = [app.mockRequest({ url: `${BASE}/orders` }, { body: "the fake" })];
  const untouched = () => {
    expect(globals.fetch).toBe(network);
    expect(globals.XMLHttpRequest).toBe(PhoneXhr);
  };

  await app.showStory({ story: [] });
  untouched();

  await app.showStory({ story: fakes });
  await expect(textOf(`${BASE}/orders`)).resolves.toBe("the fake");
  await app.showStory({ story: [] });
  untouched();

  await app.showStory({ story: fakes });
  app.clearMocks();
  untouched();

  const ordinary = await appStarting("default");
  await ordinary.showStory({ story: fakes });
  untouched();

  const inStorybook = await appStarting("storybook");
  await inStorybook.showStory({ story: fakes });
  await expect(textOf(`${BASE}/orders`)).resolves.toBe("the fake");
  inStorybook.clearMocks();
});

it("a request counts as in flight until it ends, and ending twice counts once", async () => {
  const app = await appStarting();
  const answers: Array<() => void> = [];
  globals.fetch = () =>
    new Promise<Response>((resolve) => answers.push(() => resolve(new Response("late"))));
  await app.showStory({ story: [app.mockRequest.passthrough()] });
  vi.useFakeTimers();
  // A scene that names no view waits only for the requests to go quiet.
  const waiting = async () => {
    let outcome: Awaited<ReturnType<typeof app.awaitReady>> | undefined;
    void app.awaitReady({ timeoutMs: 2_000 }).then((ended) => (outcome = ended));
    await vi.advanceTimersByTimeAsync(1_000);
    return () => outcome;
  };

  const flags = fetch(`${BASE}/flags`);
  const xhr = new globals.XMLHttpRequest!();
  xhr.open("GET", `${BASE}/orders`);
  xhr.send();
  let outcome = await waiting();
  expect(outcome()).toBeUndefined();

  // The XMLHttpRequest says it ended twice over: the fetch is still counted.
  xhr.loadEnded.forEach((ended) => ended());
  xhr.loadEnded.forEach((ended) => ended());
  await vi.advanceTimersByTimeAsync(1_500);
  expect(outcome()).toMatchObject({
    outcome: "timed-out",
    line: expect.stringContaining(`1 request still in flight: GET ${BASE}/flags`),
  });

  outcome = await waiting();
  answers[0]();
  await flags;
  await vi.advanceTimersByTimeAsync(800);
  expect(outcome()).toEqual({ outcome: "shown" });
});
