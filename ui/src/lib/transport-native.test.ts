import { expect, it, vi } from 'vitest';
import {
  clearRequestConsole,
  consoleAttemptHasError,
  useRequestConsole,
  type ConsoleTrace,
} from './request-console';
import { prepareCollection } from './collection-runner';
import { createWorkspace, newRequest, type HttpResponse } from './models';
import { clearSessionCookies, runCollection, send, sendScriptRequest } from './transport';

const { invoke } = vi.hoisted(() => ({
  invoke: vi.fn(async (): Promise<HttpResponse> => ({
    status: 200,
    duration_ms: 1,
    headers: [],
    preview: '{}',
    truncated: false,
  })),
}));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke,
  Channel: class {
    constructor(readonly onmessage?: (trace: ConsoleTrace) => void) {}
  },
}));

it('usa a sessão da iteração nas etapas e nos scripts do runner desktop', async () => {
  const collection = createWorkspace().collections[0];
  const request = {
    ...newRequest(),
    url: 'https://example.test/profile',
    scripts: {
      before:
        'pm.sendRequest("https://example.test/login", (error) => { if (error) throw error; });',
    },
  };
  const requests = [request];
  const environment = { id: 'fixture', name: 'Fixture', color: '', variables: [] };
  const run = await runCollection(
    { ...prepareCollection(collection, environment, requests, true), iterations: 2 },
    () => {},
    [],
    { collection, environment, requests },
  );

  expect(run.results.map((row) => row.status)).toEqual([200, 200]);
  expect(invoke.mock.calls).toEqual([
    ['reset_runner_cookies'],
    ['send', expect.objectContaining({ useRunnerCookies: true })],
    ['send', expect.objectContaining({ runnerStep: expect.objectContaining({ index: 0 }) })],
    ['reset_runner_cookies'],
    ['send', expect.objectContaining({ useRunnerCookies: true })],
    ['send', expect.objectContaining({ runnerStep: expect.objectContaining({ index: 1 }) })],
    ['reset_runner_cookies'],
  ]);
  await clearSessionCookies();
  expect(invoke).toHaveBeenLastCalledWith('clear_session_cookies');
});

it('cancela somente o envio escolhido mesmo antes da confirmação nativa', async () => {
  invoke.mockClear();
  const first = new AbortController();
  const second = new AbortController();
  const request = { method: 'GET' as const, url: 'https://example.test', headers: {}, body: null };
  const pending = send(request, first.signal);
  const script = sendScriptRequest(request, second.signal);
  const calls = invoke.mock.calls as unknown as [
    string,
    { executionId: string; started: { onmessage: () => void } },
  ][];
  const [, a] = calls[0];
  const [, b] = calls[1];
  expect(a.executionId).not.toBe(b.executionId);
  first.abort();
  expect(invoke).toHaveBeenCalledTimes(2);
  b.started.onmessage();
  a.started.onmessage();
  expect(invoke).toHaveBeenCalledTimes(3);
  expect(invoke).toHaveBeenLastCalledWith('cancel', { executionId: a.executionId });
  await Promise.all([pending, script]);
  second.abort();
  expect(invoke).toHaveBeenCalledTimes(3);
});

it('agrupa scripts e tráfego HTTP por tentativa, mesmo para a mesma requisição', async () => {
  clearRequestConsole();
  const collection = createWorkspace().collections[0];
  const request = {
    ...newRequest(),
    url: 'https://example.test/profile',
    scripts: {
      before:
        'console.warn("Configuração escolhida"); pm.sendRequest("https://example.test/login", () => {});',
      after: 'console.info("Resposta processada", pm.response.code);',
    },
  };
  const requests = [request];
  const environment = { id: 'fixture', name: 'Fixture', color: '', variables: [] };
  invoke.mockImplementation(async (...args: unknown[]) => {
    const options = args[1] as
      | {
          runnerStep?: { index: number };
          console?: { onmessage: (trace: ConsoleTrace) => void };
        }
      | undefined;
    const status = options?.runnerStep?.index === 0 ? 401 : 200;
    const response: HttpResponse = {
      status,
      duration_ms: 5,
      headers: [['content-type', 'application/json']],
      preview: '{"ok":true}',
      truncated: false,
    };
    if (options?.runnerStep) {
      options.console?.onmessage({
        step: options.runnerStep.index + 1,
        duration_ms: response.duration_ms,
        request: null,
        response,
        redirects: [],
        failure: null,
      });
    }
    return response;
  });
  await runCollection(
    { ...prepareCollection(collection, environment, requests, false), iterations: 2 },
    () => {},
    [request.id],
    { collection, environment, requests },
  );

  const attempts = useRequestConsole();
  expect(attempts).toHaveLength(2);
  expect(attempts.map(({ requestId }) => requestId)).toEqual([request.id, request.id]);
  expect(
    attempts.map(({ events }) =>
      events.map((event) =>
        event.type === 'script'
          ? event.script.message
          : event.type === 'http'
            ? event.trace.response?.status
            : event.type,
      ),
    ),
  ).toEqual([
    ['Configuração escolhida', 'pm.sendRequest · GET · 200', 401, 'Resposta processada 401'],
    ['Configuração escolhida', 'pm.sendRequest · GET · 200', 200, 'Resposta processada 200'],
  ]);
  expect(attempts[1].events[2]).toMatchObject({
    type: 'http',
    trace: {
      response: { headers: [['content-type', 'application/json']], preview: '{"ok":true}' },
    },
  });
  expect(attempts.filter(consoleAttemptHasError)).toEqual([attempts[0]]);
});
