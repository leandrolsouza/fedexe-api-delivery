import { expect, it, vi } from 'vitest';
import { guardExecution, type Confirmation } from './environment-protection';
import { createWorkspace, isEnvironment, isWorkspace, newRequest } from './models';

const workspace = createWorkspace();
const collection = workspace.collections[0];
const environment = { ...workspace.environments[0], protected: true };
const request = { ...newRequest(), name: 'Orders', url: 'https://example.test/?token=private' };

it.each(['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'] as const)(
  'protege o método %s',
  (method) => {
    const action = vi.fn();
    const confirm = vi.fn<(dialog: Confirmation) => void>();
    guardExecution(
      environment,
      { kind: 'manual', collection, request: { ...request, method } },
      confirm,
      action,
    );
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      expect(confirm).not.toHaveBeenCalled();
    } else {
      expect(action).not.toHaveBeenCalled();
      const [dialog] = confirm.mock.calls[0];
      expect(dialog.title).toContain(environment.name);
      expect(dialog.description).toContain(method);
      expect(dialog.description).not.toContain('private');
      dialog.action();
    }
    expect(action).toHaveBeenCalledTimes(1);
  },
);

it('exige confirmação antes de scripts herdados, coleções e carga mesmo em operações de leitura', () => {
  const action = vi.fn();
  const confirm = vi.fn();
  guardExecution(
    environment,
    {
      kind: 'manual',
      collection: { ...collection, folderPostResponses: { Users: ['pm.test("read", () => {})'] } },
      request: { ...request, method: 'GET', folder: 'Users' },
    },
    confirm,
    action,
  );
  guardExecution(
    environment,
    { kind: 'runner', steps: 8, collectionName: collection.name },
    confirm,
    action,
  );
  guardExecution(
    environment,
    { kind: 'load', users: 5, seconds: 30, collectionName: collection.name },
    confirm,
    action,
  );
  expect(confirm).toHaveBeenCalledTimes(3);
  expect(action).not.toHaveBeenCalled();
});

it('preserva ambientes antigos e rejeita valores de proteção inválidos', () => {
  const action = vi.fn();
  const confirm = vi.fn();
  for (const env of [undefined, workspace.environments[0], { ...environment, protected: false }]) {
    guardExecution(
      env,
      { kind: 'manual', collection, request: { ...request, method: 'DELETE' } },
      confirm,
      action,
    );
  }
  expect(action).toHaveBeenCalledTimes(3);
  expect(confirm).not.toHaveBeenCalled();
  expect(isWorkspace(workspace)).toBe(true);
  const invalid = { ...environment, protected: 'false' };
  expect(isEnvironment(invalid)).toBe(false);
  expect(isWorkspace({ ...workspace, environments: [invalid] })).toBe(false);
});
