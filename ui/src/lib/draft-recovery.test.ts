import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { createDraftStore, recoverDrafts } from './draft-recovery';
import { createWorkspace, exportableWorkspace } from './models';
import { draftSessionKey, removeLocalWorkspace } from './local-workspaces';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const session = new Map<string, string>();
const original = 'original';
const other = 'b2123456-1234-4321-a123-b01234567890';
const workspace = createWorkspace();
const [one, two] = workspace.collections[0].requests;
const draft = { ...one, name: 'Edited', body: 'draft-only-value' };
const drafts = { [draft.id]: draft };
beforeEach(() => {
  session.clear();
  vi.mocked(invoke).mockReset();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => session.set(key, value),
    removeItem: (key: string) => session.delete(key),
  });
  vi.stubGlobal('localStorage', { removeItem: vi.fn(), getItem: () => null });
});
afterEach(() => vi.unstubAllGlobals());

it('restaura abas por workspace sem alterar a coleção ou o backup', async () => {
  const save = createDraftStore(original, false);
  const edited = { ...drafts, [two.id]: { ...two, name: 'Second' } };
  await save(edited, workspace.collections);
  const result = await recoverDrafts(original, false, workspace);
  expect(result.drafts).toEqual(edited);
  expect(result.tabs.map((tab) => tab.requestId)).toEqual([one.id, two.id]);
  expect((await recoverDrafts(other, false, workspace)).tabs).toEqual([]);
  expect(JSON.stringify(exportableWorkspace(workspace))).not.toContain('draft-only-value');
  await save(drafts, workspace.collections);
  expect((await recoverDrafts(original, false, workspace)).drafts).toEqual(drafts);
  await save({}, workspace.collections);
  expect(session.size).toBe(0);
});

it('ignora itens já salvos ou excluídos e limpa a sessão ao apagar o workspace', async () => {
  await createDraftStore(original, false)(
    { [one.id]: one, [two.id]: { ...two, name: 'Edited' } },
    workspace.collections,
  );
  expect(
    (
      await recoverDrafts(original, false, {
        ...workspace,
        collections: [{ ...workspace.collections[0], requests: [one] }],
      })
    ).tabs,
  ).toEqual([]);
  expect(session.size).toBe(0);
  await createDraftStore(original, false)(drafts, workspace.collections);
  await removeLocalWorkspace(original, false);
  expect(session.size).toBe(0);
});

it('a falha de um item não impede a recuperação das outras abas', async () => {
  session.set(
    draftSessionKey(original),
    JSON.stringify(
      [draft, { id: two.id }].map((request) => ({
        collectionId: workspace.collections[0].id,
        request,
      })),
    ),
  );
  const result = await recoverDrafts(original, false, workspace);
  expect(result.failed).toBe(true);
  expect(result.drafts).toEqual(drafts);
});

it('preserva o workspace e sinaliza dados de recuperação danificados', async () => {
  session.set(draftSessionKey(original), '{');
  expect(await recoverDrafts(original, false, workspace)).toEqual({
    drafts: {},
    tabs: [],
    failed: true,
  });
  expect(session.size).toBe(1);
});

it('serializa gravações nativas e prioriza o descarte sobre uma edição pendente', async () => {
  const store = createDraftStore(other, true);
  let finish!: () => void;
  vi.mocked(invoke).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const first = store(drafts, workspace.collections);
  await Promise.resolve();
  const update = store({ ...drafts, [two.id]: two }, workspace.collections);
  const clear = store({}, workspace.collections);
  expect(invoke).toHaveBeenCalledTimes(1);
  finish();
  await Promise.all([first, update, clear]);
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenLastCalledWith('save_drafts', { workspaceId: other, contents: null });
  vi.mocked(invoke).mockResolvedValueOnce(
    JSON.stringify([{ collectionId: workspace.collections[0].id, request: draft }]),
  );
  expect((await recoverDrafts(other, true, workspace)).drafts).toEqual(drafts);
  expect(invoke).toHaveBeenLastCalledWith('load_drafts', { workspaceId: other });
});
