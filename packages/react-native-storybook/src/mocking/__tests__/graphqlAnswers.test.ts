/**
 * A faked answer to a GraphQL request is checked against the query text the request carried. No
 * schema is read and no value is recorded: what is wrong is named by its operation and path.
 */
import { __resetPhone, __setPhone } from '../../__tests__/__mocks__/react-native';
import { storyRunsOf } from '../../__tests__/mocking/storyRuns';

const URL = 'https://mocking.sherlo.invalid/graphql';
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  __resetPhone();
});

async function appStarting() {
  __setPhone({ constants: { mode: 'testing' } });
  vi.resetModules();
  globalThis.fetch = async () => new Response('from the network');
  const app = await import('..');
  const { activate } = storyRunsOf(app);

  /** What is found wrong when the app asks `url` for `init` and a fake answers `body`. */
  return async function findingsOf(body: unknown, init?: RequestInit, url = URL) {
    activate([app.mockRequest({}, { body })]);
    await fetch(url, init);
    // An app that polls gets the same answer again, which adds no second copy of a finding.
    await fetch(url, init);
    const findings = app.answerFindings();
    app.clearMocks();
    return findings;
  };
}

function post(query: string, operationName?: string): RequestInit {
  const body = { query, operationName, variables: { secret: 'never recorded' } };
  return { method: 'POST', body: JSON.stringify(body) };
}

type Row = [
  says: string,
  query: string,
  answer: unknown,
  wrong: Array<[kind: string, path: string, expected?: string]>,
];

const SHELF = 'query Shelf { shelf { id owner { name } books { title } } }';

const ROWS: Row[] = [
  [
    'a missing field',
    'query Shelf { shelf { id books { title pages } } }',
    { data: { shelf: { books: [{ title: 'A', pages: 3 }, { title: 'B' }] } } },
    [
      ['field-missing', 'shelf.id', 'id'],
      ['field-missing', 'shelf.books.1.pages', 'pages'],
    ],
  ],
  [
    'an extra field',
    SHELF,
    { data: { shelf: { id: 's', owner: { name: 'A', age: 3 }, books: [] } }, extensions: {} },
    [['field-extra', 'shelf.owner.age']],
  ],
  [
    'null wherever it is answered',
    SHELF,
    { data: { shelf: { id: null, owner: null, books: [null, { title: null }] } } },
    [],
  ],
  ['a null object', SHELF, { data: { shelf: null } }, []],
  [
    'a wrong type',
    SHELF,
    { data: { shelf: { id: 's', owner: 3, books: 'none' } } },
    [
      ['field-wrong-type', 'shelf.owner', 'an object or a list, the answer has a number'],
      ['field-wrong-type', 'shelf.books', 'an object or a list, the answer has a string'],
    ],
  ],
  [
    'a wrong list item',
    'query Shelf { shelf { pets { name } } }',
    { data: { shelf: { pets: ['a', { name: 'b' }] } } },
    [['field-wrong-type', 'shelf.pets.0', 'an object, the answer has a string']],
  ],
  [
    'a JSON scalar answered with an object or a list',
    'query Shelf { shelf { settings tags } }',
    { data: { shelf: { settings: { dark: true }, tags: ['a'] } } },
    [],
  ],
  [
    'a missing __typename',
    'query Shelf { shelf { __typename books { __typename title } } }',
    { data: { shelf: { books: [{ __typename: 'Book', title: 'A' }] } } },
    [['typename-missing', 'shelf']],
  ],
  [
    'union nodes',
    'query Shelf { results { __typename ... on Book { title } ... on Author { name } } }',
    {
      data: {
        results: [
          { __typename: 'Book', title: 'A' },
          // Carries a field only the Book fragment selects, so the app never reads it.
          { __typename: 'Magazine', title: 'M' },
          { __typename: 'Author' },
          // A member the query skips, rightly carrying nothing.
          { __typename: 'Poster' },
        ],
      },
    },
    [
      ['typename-matches-no-fragment', 'results.1', 'Book | Author'],
      ['field-missing', 'results.2.name', 'name'],
    ],
  ],
  [
    'interface fragments, which read like any type with no schema',
    'query Shelf { a: node { __typename id ... on Node { label } } b: node { __typename ... on Node { id } } }',
    {
      data: {
        a: { __typename: 'User', id: 'u', label: 'L' },
        b: { __typename: 'Post', id: 'p' },
      },
    },
    [],
  ],
  [
    'a fragment on a type the answer never names',
    'query Shelf { results { __typename ... on Book { title } } }',
    { data: { results: [{ __typename: 'Magazine', title: 'M' }] } },
    [],
  ],
  [
    'types named by nested spreads',
    `query Shelf { items { __typename ... on Book { title } ...Card } }
     fragment Card on Author { name ...Links }
     fragment Links on Author { homepage }`,
    {
      data: {
        items: [
          { __typename: 'Author', name: 'N', homepage: 'h' },
          { __typename: 'Magazine', homepage: 'h' },
        ],
      },
    },
    [['typename-matches-no-fragment', 'items.1', 'Book | Author']],
  ],
  [
    'fields under @include, @skip and @defer',
    'query Shelf { shelf { id owner @include(if: false) { name } other @skip(if: true) ... @defer { books } } }',
    { data: { shelf: { id: 's' } } },
    [],
  ],
  [
    'aliases, comments and named fragments',
    `# Two books side by side.
     query Shelf($a: ID!) { first: book(id: $a) { ...Card } second: book(id: "b, }2") { ...Card } }
     fragment Card on Book { __typename title by: author { name } }`,
    {
      data: {
        first: { __typename: 'Book', title: 'A', by: { name: 'N' } },
        second: { __typename: 'Book', title: 'B', author: { name: 'N' } },
      },
    },
    [
      ['field-missing', 'second.by', 'author'],
      ['field-extra', 'second.author'],
    ],
  ],
  [
    'fragments on the root type',
    `query Shelf { ...F ... on Query { motto } }
     fragment F on Query { __typename shelf { __typename page { total } } }`,
    { data: { shelf: { page: {} } } },
    [
      ['typename-missing', 'shelf'],
      ['field-missing', 'shelf.page.total', 'total'],
      ['field-missing', 'motto', 'motto'],
    ],
  ],
];

it('a fake answer is accepted or refused against the query, naming the field', async () => {
  const findingsOf = await appStarting();

  for (const [says, query, answer, wrong] of ROWS) {
    const expected = wrong.map(([kind, path, expecting]) => ({
      kind,
      operation: 'Shelf',
      path,
      ...(expecting && { expected: expecting }),
    }));
    expect(await findingsOf(answer, post(query)), says).toEqual(expected);
  }

  // A batch is checked item by item; a GET carries its query in the address; an answer given as
  // text is read the same; the operation the body names wins over the one the query names.
  const query = 'query Shelf { id }';
  const batch = { method: 'POST', body: `[${post(query).body},${post(query).body}]` };
  await expect(findingsOf([{ data: { id: 1 } }, { data: {} }], batch)).resolves.toMatchObject([
    { kind: 'field-missing', path: 'id' },
  ]);
  const got = `${URL}?query=${encodeURIComponent(query)}`;
  await expect(findingsOf('{"data":{}}', undefined, got)).resolves.toMatchObject([{ path: 'id' }]);
  await expect(findingsOf({ data: {} }, post(query, 'Named'))).resolves.toMatchObject([
    { operation: 'Named' },
  ]);

  const books = Array.from({ length: 25 }, () => ({}));
  const capped = await findingsOf({ data: { books } }, post('query Shelf { books { title } }'));
  expect(capped).toHaveLength(20);
  expect(capped[19].path).toBe('books.19.title');
});

it('an answer with no readable query is not checked', async () => {
  const findingsOf = await appStarting();
  const answer = { data: { anything: 1 } };
  const sending = (body: string) => ({ method: 'POST', body });

  await expect(findingsOf(answer, sending('{"title":"A"}'))).resolves.toEqual([]);
  await expect(findingsOf(answer, sending('plain text'))).resolves.toEqual([]);
  await expect(findingsOf(answer, undefined, `${URL}?page=2`)).resolves.toEqual([]);
  await expect(findingsOf(answer, post('query Broken { shelf { id '))).resolves.toEqual([]);
  await expect(findingsOf({ errors: [{ message: 'no' }] }, post('{ id }'))).resolves.toEqual([]);

  // A persisted query has no text to read, and the record says so.
  const persisted = JSON.stringify({
    operationName: 'Shelf',
    extensions: { persistedQuery: { version: 1, sha256Hash: 'ab12'.repeat(16) } },
  });
  await expect(findingsOf(answer, sending(persisted))).resolves.toEqual([
    { kind: 'no-query-text', operation: 'Shelf' },
  ]);
});
