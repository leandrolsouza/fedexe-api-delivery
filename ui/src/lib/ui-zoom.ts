import { isTauri } from '@tauri-apps/api/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { t } from './i18n';

const storageKey = 'fedexe.ui-zoom';
const defaultZoom = 100;
const zoomStep = 10;
const minZoom = 70;
const maxZoom = 150;

type ZoomAction = 'in' | 'out' | 'reset';

function readZoom() {
  try {
    const value = Number(localStorage.getItem(storageKey));
    if (value >= minZoom && value <= maxZoom && value % zoomStep === 0) return value;
  } catch {
    // The app can start at its default size without access to local storage.
  }
  return defaultZoom;
}

export function useUiZoom() {
  const [percent, setPercent] = useState(defaultZoom);
  const applied = useRef(defaultZoom);
  const pending = useRef(Promise.resolve());
  const change = useCallback((action?: ZoomAction) => {
    // Apply changes in order when shortcut repeats arrive before WebView2 responds.
    pending.current = pending.current.then(async () => {
      const current = applied.current;
      const next =
        action === undefined
          ? readZoom()
          : action === 'reset'
            ? defaultZoom
            : Math.min(
                maxZoom,
                Math.max(minZoom, current + (action === 'in' ? zoomStep : -zoomStep)),
              );
      if (next === current) return;

      try {
        if (isTauri()) {
          const { getCurrentWebview } = await import('@tauri-apps/api/webview');
          await getCurrentWebview().setZoom(next / 100);
        } else {
          document.documentElement.style.setProperty('--ui-zoom', String(next / 100));
        }
      } catch {
        toast.error(t('Não foi possível alterar o zoom da interface.'));
        return;
      }

      applied.current = next;
      setPercent(next);
      if (action === undefined) return;
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {
        toast.error(t('Não foi possível salvar as preferências do aplicativo.'));
      }
    });
  }, []);

  useEffect(() => {
    change();
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
      const action =
        event.key === '+' || event.key === '='
          ? 'in'
          : event.key === '-'
            ? 'out'
            : event.key === '0'
              ? 'reset'
              : undefined;
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      change(action);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [change]);

  return {
    percent,
    change,
    canDecrease: percent > minZoom,
    canIncrease: percent < maxZoom,
    canReset: percent !== defaultZoom,
  };
}

export type UiZoom = ReturnType<typeof useUiZoom>;
