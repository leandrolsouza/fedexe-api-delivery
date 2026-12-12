import { invoke } from '@tauri-apps/api/core';
import { draftSessionKey as sessionKey, originalWorkspaceId } from './local-workspaces';
import { validCollection, type RequestItem, type Workspace } from './models';

export type Drafts = Record<string, RequestItem>;
export type Recovery = {
  drafts: Drafts;
  tabs: { collectionId: string; requestId: string }[];
  failed?: boolean;
};

const args = (id: string) => ({ workspaceId: id === originalWorkspaceId ? null : id });

export async function recoverDrafts(
  id: string,
  native: boolean,
  workspace: Workspace,
): Promise<Recovery> {
  try {
    const raw = native
      ? await invoke<string | null>('load_drafts', args(id))
      : sessionStorage.getItem(sessionKey(id));
    if (raw === null) return { drafts: {}, tabs: [] };
    const items: unknown = JSON.parse(raw);
    if (!Array.isArray(items)) throw new Error();
    const recovered = new Map<string, RequestItem>();
    const tabs = [];
    let failed = false;
    for (const item of items) {
      const collection = workspace.collections.find((c) => c.id === item?.collectionId);
      const request: RequestItem = item?.request;
      const saved = collection?.requests.find((r) => r.id === request?.id);
      if (!saved || !collection || recovered.has(saved.id)) continue;
      if (!validCollection({ ...collection, requests: [request] })) {
        failed = true;
        continue;
      }
      if (JSON.stringify(saved) === JSON.stringify(request)) continue;
      recovered.set(saved.id, request);
      tabs.push({ collectionId: collection.id, requestId: saved.id });
    }
    const drafts = Object.fromEntries(recovered);
    // A crash may have interrupted cleanup after the workspace was saved.
    if (!failed && items.length !== tabs.length) {
      try {
        await createDraftStore(id, native)(drafts, workspace.collections);
      } catch {
        failed = true;
      }
    }
    return { drafts, tabs, ...(failed && { failed: true }) };
  } catch {
    // A damaged recovery file must never block the saved workspace.
    return { drafts: {}, tabs: [], failed: true };
  }
}

export function createDraftStore(id: string, native: boolean) {
  let queue = Promise.resolve();
  let revision = 0;
  function write(contents: string | null) {
    if (!native) {
      if (contents === null) sessionStorage.removeItem(sessionKey(id));
      else sessionStorage.setItem(sessionKey(id), contents);
      return;
    }
    return invoke<void>('save_drafts', { ...args(id), contents });
  }

  return async (drafts: Drafts, collections: Workspace['collections']) => {
    const current = ++revision;
    function persist() {
      if (current !== revision) return;
      const entries = Object.values(drafts).map((request) => ({
        collectionId: collections.find((c) => c.requests.some((r) => r.id === request.id))?.id,
        request,
      }));
      return write(entries.length ? JSON.stringify(entries) : null);
    }
    // Session storage must be updated synchronously before a browser reload.
    if (!native) return persist();
    const pending = queue.then(persist);
    queue = pending.catch(() => {});
    return pending;
  };
}
