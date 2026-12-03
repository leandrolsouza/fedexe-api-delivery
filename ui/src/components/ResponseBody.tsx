import { javascriptLanguage } from '@codemirror/lang-javascript';
import { syntaxHighlighting } from '@codemirror/language';
import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  search,
  searchKeymap,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { classHighlighter } from '@lezer/highlight';
import { EditorView, keymap, lineNumbers, runScopeHandlers, type Panel } from '@codemirror/view';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { t, useLocale } from '../lib/i18n';

function createResponseSearch(view: EditorView): Panel {
  const dom = document.createElement('div');
  dom.className = 'response-search';
  dom.setAttribute('role', 'search');
  dom.setAttribute('aria-label', t('Buscar na resposta'));

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'input';
  input.placeholder = t('Buscar na resposta');
  input.setAttribute('aria-label', input.placeholder);
  input.setAttribute('main-field', 'true');
  input.spellcheck = false;

  const status = document.createElement('span');
  status.setAttribute('role', 'status');

  function button(label: string, action: (view: EditorView) => boolean, icon: string) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'inline-icon';
    element.title = label;
    element.setAttribute('aria-label', label);
    element.textContent = icon;
    element.addEventListener('click', () => action(view));
    return element;
  }

  const previous = button(t('Ocorrência anterior'), findPrevious, '↑');
  const next = button(t('Próxima ocorrência'), findNext, '↓');
  dom.append(input, status, previous, next, button(t('Fechar'), closeSearchPanel, '×'));

  function updateQuery() {
    const query = getSearchQuery(view.state);
    if (input.value !== query.search) input.value = query.search;
    let count = 0;
    if (query.valid) {
      const cursor = query.getCursor(view.state);
      while (!cursor.next().done) count++;
    }
    status.textContent = query.valid ? t('Ocorrências: {0}', count) : '';
    previous.disabled = next.disabled = count === 0;
  }

  input.addEventListener('input', () => {
    const query = new SearchQuery({ search: input.value, literal: true });
    view.dispatch({ effects: setSearchQuery.of(query) });
  });
  dom.addEventListener('keydown', (event) => {
    if (runScopeHandlers(view, event, 'search-panel')) event.preventDefault();
    else if (event.key === 'Enter' && event.target === input) {
      event.preventDefault();
      (event.shiftKey ? findPrevious : findNext)(view);
    }
  });
  updateQuery();

  return {
    dom,
    top: true,
    mount() {
      input.focus();
      input.select();
    },
    update(update) {
      if (
        update.docChanged ||
        !getSearchQuery(update.startState).eq(getSearchQuery(update.state))
      ) {
        updateQuery();
      }
    },
  };
}

const jsonExpression = javascriptLanguage.configure({ top: 'SingleExpression' });

export default function ResponseBody({
  value,
  json,
  wrap,
  openFind,
  pendingFind,
}: {
  value: string;
  json: boolean;
  wrap: boolean;
  openFind: RefObject<(() => void) | null>;
  pendingFind: RefObject<boolean>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const locale = useLocale();

  useLayoutEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      doc: value,
      parent: host.current,
      extensions: [
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        EditorView.contentAttributes.of({
          'aria-label': t('Corpo da resposta'),
          'aria-readonly': 'true',
          tabindex: '0',
        }),
        lineNumbers(),
        search({ createPanel: createResponseSearch, literal: true }),
        keymap.of(searchKeymap),
        ...(wrap ? [EditorView.lineWrapping] : []),
        ...(json ? [jsonExpression, syntaxHighlighting(classHighlighter)] : []),
      ],
    });
    const open = () => openSearchPanel(view);
    openFind.current = open;
    if (pendingFind.current) {
      queueMicrotask(() => {
        if (openFind.current !== open) return;
        pendingFind.current = false;
        open();
      });
    }
    return () => {
      openFind.current = null;
      view.destroy();
    };
  }, [value, json, wrap, openFind, pendingFind, locale]);

  return <div className="response-code" ref={host} />;
}
