import { useState } from 'react';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { t } from '../lib/i18n';
import {
  effectiveAuth,
  isSecretHeader,
  redactValues,
  type Collection,
  type Environment,
  type RequestItem,
} from '../lib/models';
import { sensitiveField, type ResponseField } from '../lib/response-fields';
import type { VariableCreation } from './VariableUrlInput';
import { Dialog } from './ui/dialog';
import { Button } from './ui/button';

type Props = VariableCreation & {
  fields: ResponseField[];
  selected: ResponseField;
  collection: Collection;
  environment?: Environment;
  sessionVariables?: ReadonlyMap<string, string | null>;
  request: RequestItem;
  onChange: (patch: Partial<RequestItem>) => void;
  onClose: () => void;
  copy: (text: string) => void;
};

export default function ResponseActions({
  fields,
  selected,
  collection,
  environment,
  sessionVariables,
  request,
  onChange,
  onClose,
  copy,
  creationTargets = [],
  onCreateVariable,
}: Props) {
  const [field, setField] = useState(selected);
  const [filter, setFilter] = useState('');
  const [name, setName] = useState(selected.name);
  const [destination, setDestination] = useState(environment ? 'environment' : 'collection');
  const [secret, setSecret] = useState(false);
  const [mode, setMode] = useState<'test' | 'variable' | 'extract'>();
  const target = creationTargets.find((item) => item.source === destination);
  const { path, value } = field;
  const variables = [...collection.variables, ...(environment?.variables ?? [])];
  const auth = effectiveAuth(request, collection);
  const protectedValues = [
    auth.password,
    auth.token,
    auth.value,
    auth.oauth?.client_secret ?? '',
    ...request.headers
      .filter((row) => isSecretHeader(row, collection, environment))
      .map((row) => row.value),
    ...[
      ...request.params,
      ...request.form,
      ...(request.pathParams ?? []),
      ...(request.multipart ?? []),
    ]
      .filter((row) => row.secret || sensitiveField(row.key))
      .map((row) => row.value),
    ...variables.filter((row) => row.secret || sensitiveField(row.key)).map((row) => row.value),
    ...(sessionVariables?.values() ?? []),
  ];
  const sensitive =
    value !== null &&
    (field.sensitive || redactValues(String(value), protectedValues) !== String(value));
  const forceSecret = sensitive || sensitiveField(name);
  const action =
    value === null ? 'test' : sensitive && mode !== 'extract' ? 'variable' : (mode ?? 'test');
  const labels = {
    test: t('Adicionar teste'),
    variable: t('Criar variável'),
    extract: t('Extrair no runner'),
  };
  const query = filter.trim().toLowerCase();
  const visible = query
    ? fields.filter((item) => item.path.toLowerCase().includes(query)).slice(0, 200)
    : fields.slice(0, 200);
  const matches = path.toLowerCase().includes(query);
  const submit = () => {
    if (!matches) return;
    if (action === 'test') {
      if (sensitive) return;
      if (request.tests.some((test) => test.type === 'json' && test.pointer === path)) {
        toast.error(t('Já existe um teste para este caminho. Edite-o em Testes.'));
        return;
      }
      onChange({ tests: [...request.tests, { type: 'json', pointer: path, equals: value }] });
      toast.success(t('Teste adicionado ao rascunho. Salve com Ctrl+S.'));
    } else {
      const key = name.trim();
      if (!/^[\p{L}\p{M}\p{N}_.-]+$/u.test(key)) {
        toast.error(t('Use letras, números, ponto, hífen ou sublinhado no nome.'));
        return;
      }
      if (
        Object.hasOwn(request.extract, key) ||
        (action === 'variable' &&
          (variables.some((row) => row.key === key) || sessionVariables?.get(key) != null))
      ) {
        toast.error(t('Já existe uma variável ou extração com esse nome no workspace.'));
        return;
      }
      if (action === 'extract') {
        onChange({ extract: { ...request.extract, [key]: path } });
        toast.success(t('Extração adicionada ao rascunho. Salve com Ctrl+S.'));
      } else {
        if (!target || !onCreateVariable) return;
        onCreateVariable(key, String(value), target, forceSecret || secret);
      }
    }
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('Criar do JSON')}
      description={t('Escolha um campo da resposta e como usá-lo.')}
    >
      <form
        className="response-actions-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {fields.length > 200 && (
          <input
            className="input"
            placeholder={t('Buscar caminho JSON')}
            aria-label={t('Buscar caminho JSON')}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        )}
        <label>
          {t('Campo JSON')}
          <span className="response-field-row">
            <select
              className="input mono"
              aria-label={t('Campo JSON')}
              value={path}
              onChange={(event) => {
                const next = fields.find((item) => item.path === event.target.value);
                if (!next) return;
                setField(next);
                setName(next.name);
                setSecret(false);
              }}
            >
              {!visible.includes(field) && <option value={path}>{path || '(JSON)'}</option>}
              {visible.map((item) => (
                <option key={item.path} value={item.path}>
                  {item.path || '(JSON)'}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={t('Copiar JSON Pointer')}
              title={t('Copiar JSON Pointer')}
              onClick={() => copy(path)}
            >
              <Copy size={14} />
            </Button>
          </span>
        </label>
        <code>
          {sensitive || (action === 'variable' && (secret || forceSecret))
            ? '••••••••'
            : JSON.stringify(value)}
        </code>
        <div className="response-field-row">
          {(['test', 'variable', 'extract'] as const).map((key) => (
            <Button
              key={key}
              type="button"
              size="sm"
              aria-pressed={action === key}
              variant={action === key ? 'secondary' : 'outline'}
              disabled={
                key === 'test'
                  ? sensitive
                  : value === null || (key === 'variable' && !onCreateVariable)
              }
              onClick={() => setMode(key)}
            >
              {key === 'test'
                ? t('Teste JSON')
                : key === 'variable'
                  ? t('Variável')
                  : t('Extração de variáveis')}
            </Button>
          ))}
        </div>
        {action !== 'test' && (
          <label>
            {t('Nome')}
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
        )}
        {action === 'variable' && (
          <>
            <label>
              {t('Criar em')}
              <select
                className="input"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
              >
                {creationTargets.map((item) => (
                  <option key={item.source} value={item.source}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="variable-create-secret">
              <input
                type="checkbox"
                checked={forceSecret || secret}
                disabled={forceSecret}
                onChange={(event) => setSecret(event.target.checked)}
              />
              {t('Marcar como segredo')}
            </label>
          </>
        )}
        <p>
          {sensitive && action !== 'extract'
            ? t('Campos sensíveis só podem virar segredos ou extrações do runner.')
            : action === 'extract'
              ? t(
                  'Mapeie nomes para JSON Pointers. Os valores são isolados por execução do runner.',
                )
              : action === 'test'
                ? t('O valor esperado ficará salvo na requisição e nos arquivos exportados.')
                : t('A variável será salva imediatamente no destino escolhido.')}
        </p>
        <div className="dialog-footer">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button
            type="submit"
            disabled={
              !matches ||
              (action === 'test' ? sensitive : !name.trim() || (action === 'variable' && !target))
            }
          >
            {labels[action]}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
