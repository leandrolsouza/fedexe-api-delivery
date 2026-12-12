import { useMemo, useState, useRef, useLayoutEffect } from 'react';
import { Dialog } from './ui/dialog';
import { EyeOff, Pin, PinOff, Maximize2, ChevronUp, ChevronDown } from 'lucide-react';
import { t, formatNumber } from '../lib/i18n';
import {
  compareJson,
  changedText,
  type Difference,
  snapshot,
  type EditorResponse,
  type Snapshot,
} from '../lib/response-diff';
import { responseJson } from '../lib/response-tests';
import { Button } from './ui/button';

function DiffValues({ row }: { row: Difference }) {
  const strings = useMemo(
    () =>
      row.before?.startsWith('"') && row.after?.startsWith('"')
        ? changedText(row.before, row.after)
        : undefined,
    [row],
  );
  return (
    <div className="diff-columns">
      {(['before', 'after'] as const).map((side) => (
        <code
          key={side}
          className={row[side] === undefined ? '' : side === 'before' ? 'removed' : 'added'}
        >
          {strings
            ? strings[side].map(({ text, changed }, index) =>
                changed ? <mark key={index}>{text}</mark> : text,
              )
            : (row[side] ?? '—')}
        </code>
      ))}
    </div>
  );
}
function summary(value: Snapshot) {
  return [
    value.environment || t('Sem ambiente'),
    value.status,
    formatNumber(value.duration_ms) + ' ms',
  ].join(' · ');
}

export default function ResponseDiff({
  response,
  onChange,
}: {
  response: EditorResponse;
  onChange: (patch: Partial<Pick<EditorResponse, 'ignored' | 'pinned'>>) => void;
}) {
  const { pinned, previous, ignored, preview, truncated } = response;
  const base = pinned ?? previous;
  const [limit, setLimit] = useState(50);
  const result = useMemo(() => base && compareJson(base, response), [base, preview, truncated]);
  const valid = useMemo(() => !responseJson(response).error, [preview, truncated]);
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<'all' | Difference['kind']>('all');
  const [index, setIndex] = useState(-1);
  const root = useRef<HTMLElement>(null);
  const available =
    result && 'rows' in result ? result.rows.filter((row) => !ignored.includes(row.path)) : [];
  const rows = filter === 'all' ? available : available.filter((row) => row.kind === filter);
  const counts = { all: available.length, added: 0, removed: 0, changed: 0 };
  for (const row of available) counts[row.kind]++;
  const filters = {
    all: t('Todas'),
    added: t('Adicionados'),
    removed: t('Removidos'),
    changed: t('Alterados'),
  };
  function move(step: number) {
    if (!rows.length) return;
    const next =
      index < 0 ? (step < 0 ? rows.length - 1 : 0) : (index + step + rows.length) % rows.length;
    setLimit((current) => Math.max(current, next + 1));
    setIndex(next);
  }
  useLayoutEffect(() => {
    if (index < 0) return;
    const row = root.current?.querySelector<HTMLElement>('.diff-entry.current');
    const panel = root.current?.parentElement;
    if (row && panel)
      panel.scrollTop +=
        row.getBoundingClientRect().top -
        panel.getBoundingClientRect().top -
        (root.current?.querySelector<HTMLElement>('.diff-summary')?.offsetHeight ||
          root.current?.querySelector<HTMLElement>('.diff-summary .diff-columns')?.offsetHeight ||
          0) -
        6;
  }, [index, expanded]);
  const labels = { added: t('Adicionado'), removed: t('Removido'), changed: t('Alterado') };
  const errors = {
    truncated: t('Uma das respostas está truncada. A comparação exige dois corpos completos.'),
    invalid: t('A comparação exige duas respostas JSON válidas.'),
    complex: t('A estrutura JSON excede o limite de comparação.'),
  };
  const content = (
    <section ref={root} className="response-diff" aria-label={t('Comparar')}>
      <div className="diff-actions">
        <Button
          size="sm"
          variant={pinned ? 'secondary' : 'outline'}
          disabled={!pinned && !valid}
          onClick={() => {
            setLimit(50);
            setFilter('all');
            setIndex(-1);
            onChange({ pinned: pinned ? undefined : snapshot(response) });
          }}
        >
          {pinned ? <PinOff size={13} /> : <Pin size={13} />}
          {pinned ? t('Desafixar referência') : t('Fixar resposta atual')}
        </Button>
        {ignored.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setFilter('all');
              setIndex(-1);
              onChange({ ignored: [] });
            }}
          >
            {t('Restaurar campos ignorados ({0})', ignored.length)}
          </Button>
        )}
        {!expanded && (
          <Button
            size="icon"
            variant="ghost"
            className="diff-expand"
            title={t('Maximizar comparação')}
            aria-label={t('Maximizar comparação')}
            onClick={() => setExpanded(true)}
          >
            <Maximize2 size={15} />
          </Button>
        )}
      </div>
      <div className="diff-summary">
        {available.length > 0 && (
          <div className="diff-filters">
            {(['all', 'added', 'removed', 'changed'] as const).map((kind) => (
              <button
                type="button"
                key={kind}
                className={kind}
                aria-pressed={filter === kind}
                disabled={!counts[kind]}
                onClick={() => {
                  setFilter(kind);
                  setIndex(-1);
                  setLimit(50);
                  if (root.current?.parentElement) root.current.parentElement.scrollTop = 0;
                }}
              >
                {filters[kind]} <b>{formatNumber(counts[kind])}</b>
              </button>
            ))}
            <span className="diff-nav">
              <span aria-live="polite">
                {index < 0 ? '–' : index + 1} / {rows.length}
              </span>
              <button
                className="inline-icon"
                title={t('Diferença anterior')}
                aria-label={t('Diferença anterior')}
                onClick={() => move(-1)}
              >
                <ChevronUp size={15} />
              </button>
              <button
                className="inline-icon"
                title={t('Próxima diferença')}
                aria-label={t('Próxima diferença')}
                onClick={() => move(1)}
              >
                <ChevronDown size={15} />
              </button>
            </span>
          </div>
        )}
        {base && (
          <div className="diff-columns">
            <div>
              <strong>{pinned ? t('Referência') : t('Anterior')}</strong>
              {summary(base)}
            </div>
            <div>
              <strong>{t('Atual')}</strong>
              {summary(response)}
            </div>
          </div>
        )}
      </div>
      {!result ? (
        <p>
          {truncated
            ? errors.truncated
            : !valid
              ? errors.invalid
              : t('Envie a requisição novamente para comparar as respostas desta aba.')}
        </p>
      ) : 'error' in result ? (
        <p>{errors[result.error]}</p>
      ) : (
        <>
          {result.limited && (
            <p>{t('Apenas as primeiras {0} diferenças são exibidas.', result.rows.length)}</p>
          )}
          {!rows.length && (
            <p>
              {result.rows.length
                ? t('Todas as diferenças exibidas foram ignoradas.')
                : t('Os corpos JSON são iguais.')}
            </p>
          )}
          {rows.slice(0, limit).map((row, i) => (
            <div className={i === index ? 'diff-entry current' : 'diff-entry'} key={row.path}>
              <div className="diff-path">
                <span className={row.kind}>{labels[row.kind]}</span>
                <code>{row.path || '(JSON)'}</code>
                {row.path && (
                  <button
                    type="button"
                    className="inline-icon"
                    aria-label={t('Ignorar campo {0}', row.path)}
                    title={t('Ignorar campo {0}', row.path)}
                    onClick={() => {
                      setIndex(-1);
                      if (rows.length === 1) setFilter('all');
                      onChange({ ignored: [...ignored, row.path] });
                    }}
                  >
                    <EyeOff size={13} />
                  </button>
                )}
              </div>
              <DiffValues row={row} />
            </div>
          ))}
          {rows.length > limit && (
            <Button size="sm" variant="outline" onClick={() => setLimit(limit + 50)}>
              {t('Mostrar mais diferenças')}
            </Button>
          )}
        </>
      )}
    </section>
  );
  return expanded ? (
    <Dialog
      open
      onOpenChange={(open) => setExpanded(open)}
      title={t('Comparar')}
      className="diff-dialog"
      description={t('Comparar respostas JSON')}
    >
      <div className="diff-scroll">{content}</div>
    </Dialog>
  ) : (
    content
  );
}
