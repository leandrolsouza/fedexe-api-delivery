import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { createDraftStore, type Drafts, type Recovery } from './draft-recovery';
import { t } from './i18n';
import type { Workspace } from './models';

export function useDraftRecovery(
  id: string,
  native: boolean,
  initial: Recovery | undefined,
  drafts: Drafts,
  workspace: Workspace,
  persisted: Workspace | undefined,
  blocked: boolean,
) {
  const [store] = useState(() => createDraftStore(id, native));
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  const last = useRef(initial?.drafts ?? drafts);
  const inFlight = useRef<Drafts | undefined>(undefined);
  const lastWrite = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const closing = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    if (initial?.failed)
      toast.error(t('Não foi possível recuperar os rascunhos deste workspace.'), {
        id: 'draft-load',
      });
    if (initial?.tabs.length)
      toast.success(
        t('Rascunhos recuperados: {0}. Revise e salve com Ctrl+S.', initial.tabs.length),
        { id: 'draft-restored' },
      );
  }, [initial]);

  useLayoutEffect(() => {
    if (blocked || closing.current || drafts === last.current) return;
    // Do not drop the recovery copy until Ctrl+S has committed the workspace.
    const removing = Object.keys(inFlight.current ?? last.current).some(
      (key) => !Object.hasOwn(drafts, key),
    );
    if (workspace !== persisted && removing) return;
    if (!inFlight.current && !Object.keys(last.current).length && !Object.keys(drafts).length) {
      setPending(false);
      return;
    }
    const version = ++generation.current;
    setPending(true);
    const save = () => {
      inFlight.current = drafts;
      lastWrite.current = Date.now();
      void store(drafts, workspace.collections).then(
        () => {
          if (version !== generation.current) return;
          inFlight.current = undefined;
          last.current = drafts;
          setPending(false);
          toast.dismiss('draft-write');
        },
        () => {
          if (version !== generation.current) return;
          setPending(false);
          toast.error(t('Não foi possível atualizar a cópia de recuperação dos rascunhos.'), {
            id: 'draft-write',
            duration: Infinity,
            action: { label: t('Tentar novamente'), onClick: () => setRetry((n) => n + 1) },
          });
        },
      );
    };
    const delay =
      native && !removing && Object.keys(drafts).length
        ? Math.max(0, 350 - (Date.now() - lastWrite.current))
        : 0;
    if (delay) timer.current = window.setTimeout(save, delay);
    else save();
    return () => window.clearTimeout(timer.current);
  }, [drafts, workspace, persisted, blocked, retry, store, native]);

  const discardAndClose = useCallback(async () => {
    if (closing.current) return;
    closing.current = true;
    window.clearTimeout(timer.current);
    try {
      if (!blocked && (pending || Object.keys(drafts).length || Object.keys(last.current).length))
        await store({}, []);
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().destroy();
    } catch {
      closing.current = false;
      setRetry((n) => n + 1);
      toast.error(t('Não foi possível fechar o app e descartar os rascunhos.'));
    }
  }, [blocked, pending, drafts, store]);
  return { pending, discardAndClose };
}
