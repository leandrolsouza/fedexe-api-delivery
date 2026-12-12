import { invoke, isTauri } from '@tauri-apps/api/core';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { isFindShortcut } from './lib/keyboard';
import './styles.css';
import './editor-layout.css';

if (isTauri()) {
  document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';

  // In older WebView2 runtimes, cancel the browser action from the page as well.
  window.addEventListener('keydown', (event) => {
    if (isFindShortcut(event) || event.key === 'F3') event.preventDefault();
  });

  document.addEventListener('contextmenu', (event) => {
    // Let the app's context menus run first and keep the WebView's text-editing actions.
    if (event.defaultPrevented) return;

    const target = event.target;
    const isTextEditor =
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.matches(
          'textarea:enabled, input:enabled:is([type="text"], [type="search"], [type="url"], [type="email"], [type="tel"], [type="password"], [type="number"], :not([type]))',
        ));

    if (!isTextEditor) event.preventDefault();
  });
}

function DesktopReady() {
  useEffect(() => {
    if (!isTauri()) return;
    // Use a task after the first commit since a hidden WebView can throttle animation frames.
    const show = window.setTimeout(() => {
      void invoke('show_main_window').catch((error) => console.error(error));
    }, 0);
    return () => window.clearTimeout(show);
  }, []);
  return null;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <DesktopReady />
  </StrictMode>,
);
