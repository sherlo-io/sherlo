/**
 * The service the tool talks to: one real HTTP server on this machine. It answers the service's
 * GraphQL operations, takes uploads, and serves any other address a test gives a route for.
 *
 * It answers as a real GraphQL service does: only the fields the request selects, and null for a
 * selected field the test says nothing about.
 */
import {
  getOperationAST,
  parse,
  type DocumentNode,
  type FragmentDefinitionNode,
  type SelectionSetNode,
} from 'graphql';
import http from 'http';
import type { AddressInfo, Socket } from 'net';

export type ServiceRequest = {
  operation: string;
  variables: Record<string, any>;
  headers: http.IncomingHttpHeaders;
};

export type Upload = { name: string; body: Buffer };

type AnswerFunction = (variables: Record<string, any>) => unknown;

/** What a route is handed, and what it answers: a body that is an object is sent as JSON. */
export type RouteHandler = (request: {
  url: URL;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}) => RouteAnswer | Promise<RouteAnswer>;
type RouteAnswer = { status?: number; body?: string | Buffer | object };

const GRAPHQL_PATH = '/graphql';
const UPLOADS_PATH = '/uploads/';

export async function startService() {
  const answers = new Map<string, AnswerFunction>();
  const refusals = new Map<string, { errorType: string; message: string }>();
  const routes = new Map<string, RouteHandler>();
  const uploadFailures = new Map<string, number>();
  const requests: ServiceRequest[] = [];
  const uploads: Upload[] = [];

  function answerGraphql(headers: http.IncomingHttpHeaders, body: Buffer): RouteAnswer {
    const { query, operationName, variables = {} } = JSON.parse(body.toString('utf8'));
    const document = parse(query);
    const operationNode = getOperationAST(document, operationName);
    const operation: string = operationName ?? operationNode?.name?.value;
    requests.push({ operation, variables, headers });

    const refusal = refusals.get(operation);
    if (refusal) return { body: { data: null, errors: [refusal] } };

    const answer = answers.get(operation);
    if (!answer || !operationNode) {
      return {
        body: {
          data: null,
          errors: [{ errorType: 'NoAnswer', message: `outside world: no answer for ${operation}` }],
        },
      };
    }

    // An answer is the value of the operation's one field; an operation of several names them all.
    const { selectionSet } = operationNode;
    const [firstField] = selectionSet.selections;
    const value = answer(variables);
    const isOneField = selectionSet.selections.length === 1 && firstField.kind === 'Field';
    const data = isOneField ? { [firstField.name.value]: value } : value;
    return { body: { data: selectedFieldsOf(data, selectionSet, fragmentsOf(document)) } };
  }

  function takeUpload(name: string, body: Buffer): RouteAnswer {
    const failure = uploadFailures.get(name);
    if (failure) return { status: failure, body: `outside world: the upload ${name} fails` };
    uploads.push({ name, body });
    return {};
  }

  async function answerRequest(request: http.IncomingMessage): Promise<RouteAnswer> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const { method = 'GET', headers } = request;
    const url = new URL(request.url ?? '/', origin);

    const route = routes.get(`${method} ${url.pathname}`);
    if (route) return route({ url, headers, body });
    if (method === 'POST' && url.pathname === GRAPHQL_PATH) return answerGraphql(headers, body);
    if (method === 'PUT' && url.pathname.startsWith(UPLOADS_PATH)) {
      return takeUpload(decodeURIComponent(url.pathname.slice(UPLOADS_PATH.length)), body);
    }
    return { status: 501, body: `outside world: no answer for ${method} ${url.pathname}` };
  }

  const server = http.createServer(async (request, response) => {
    const { status = 200, body = '' } = await answerRequest(request).catch(
      (error): RouteAnswer => ({ status: 500, body: `outside world: ${error.message}` })
    );
    const isJson = typeof body === 'object' && !Buffer.isBuffer(body);
    response.writeHead(status, {
      'Content-Type': isJson ? 'application/json' : 'application/octet-stream',
    });
    response.end(isJson ? JSON.stringify(body) : body);
  });

  const sockets = new Set<Socket>();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;

  return {
    port,
    server,
    /** The service's address, which the tool is pointed at. */
    url: `${origin}${GRAPHQL_PATH}`,

    /** The operation's answer from now on: a value, or a function of the request's variables. */
    answer(operation: string, value: AnswerFunction | object | null) {
      refusals.delete(operation);
      answers.set(operation, typeof value === 'function' ? (value as AnswerFunction) : () => value);
    },

    /** From now on the service refuses the operation with this error. */
    refuse(operation: string, error: { errorType: string; message: string }) {
      refusals.set(operation, error);
    },

    /** Every GraphQL request so far, in order: of one operation, or of all of them. */
    requests(operation?: string): ServiceRequest[] {
      return requests.filter((request) => !operation || request.operation === operation);
    },

    /** Every file that arrived, in order. */
    uploads,

    /** The address a file of this name is uploaded to. */
    uploadUrl: (name: string) => `${origin}${UPLOADS_PATH}${encodeURIComponent(name)}`,

    /** From now on every try to upload the file is answered with this HTTP status. */
    failUpload(name: string, status: number) {
      uploadFailures.set(name, status);
    },

    /** Answers any other address, such as a CI service's token request. */
    route(method: string, path: string, handler: RouteHandler) {
      routes.set(`${method} ${path}`, handler);
    },

    async close() {
      const closed = new Promise((resolve) => server.close(resolve));
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}

type Fragments = Map<string, FragmentDefinitionNode>;

function fragmentsOf(document: DocumentNode): Fragments {
  const fragments: Fragments = new Map();
  for (const definition of document.definitions) {
    if (definition.kind === 'FragmentDefinition') fragments.set(definition.name.value, definition);
  }
  return fragments;
}

/** The value as the request selects it: its other fields left out, a missing one null. */
function selectedFieldsOf(
  value: any,
  selectionSet: SelectionSetNode | undefined,
  fragments: Fragments
): unknown {
  if (value === undefined || value === null) return null;
  if (!selectionSet) return value;
  if (Array.isArray(value)) {
    return value.map((item) => selectedFieldsOf(item, selectionSet, fragments));
  }

  const selected: Record<string, unknown> = {};
  for (const selection of selectionSet.selections) {
    if (selection.kind === 'Field') {
      const name = selection.name.value;
      // Only the test can name a type: nothing here knows the service's schema.
      if (name === '__typename' && !(name in value)) continue;
      const answered = selectedFieldsOf(value[name], selection.selectionSet, fragments);
      const key = selection.alias?.value ?? name;
      selected[key] = mergedFields(selected[key], answered);
      continue;
    }

    const fragment =
      selection.kind === 'FragmentSpread' ? fragments.get(selection.name.value)! : selection;
    const typeName = fragment.typeCondition?.name.value;
    if (typeName && value.__typename && typeName !== value.__typename) continue;
    const answered = selectedFieldsOf(value, fragment.selectionSet, fragments);
    for (const [key, field] of Object.entries(answered as object)) {
      selected[key] = mergedFields(selected[key], field);
    }
  }
  return selected;
}

/** One field that two fragments select, each with fields of its own. */
function mergedFields(first: unknown, second: unknown): unknown {
  const areObjects = [first, second].every((each) => each && typeof each === 'object');
  if (!areObjects) return second;
  if (Array.isArray(second)) {
    return second.map((item, index) => mergedFields((first as unknown[])[index], item));
  }
  const merged: Record<string, unknown> = { ...(first as object) };
  for (const [key, field] of Object.entries(second as object)) {
    merged[key] = mergedFields(merged[key], field);
  }
  return merged;
}
