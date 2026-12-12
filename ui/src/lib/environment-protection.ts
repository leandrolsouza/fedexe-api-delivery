import { formatNumber, t } from './i18n';
import { hasRunScripts, type Collection, type Environment, type RequestItem } from './models';

export type Confirmation = {
  title: string;
  description: string;
  label: string;
  action: () => void;
};

type Operation =
  | { kind: 'manual'; collection: Collection; request: RequestItem }
  | { kind: 'runner'; steps: number; collectionName: string }
  | { kind: 'load'; users: number; seconds: number; collectionName: string };

export function guardExecution(
  environment: Environment | undefined,
  operation: Operation,
  confirm: (dialog: Confirmation) => void,
  action: () => void,
) {
  if (!environment?.protected) return action();
  let description: string;
  let label: string;
  switch (operation.kind) {
    case 'manual': {
      const { request, collection } = operation;
      if (
        ['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
        !hasRunScripts(collection, [request])
      )
        return action();
      description = t(
        '{0} · {1}. Esta requisição ou seus scripts podem alterar dados.',
        request.method,
        request.name,
      );
      label = t('Enviar');
      break;
    }
    case 'runner':
      description = t(
        'Executar a coleção {0} neste ambiente? Total de etapas: {1}.',
        operation.collectionName,
        formatNumber(operation.steps),
      );
      label = t('Executar');
      break;
    case 'load':
      description = t(
        'Iniciar teste de carga em {0} com até {1} usuários virtuais por {2} s?',
        operation.collectionName,
        formatNumber(operation.users),
        formatNumber(operation.seconds),
      );
      label = t('Iniciar teste de carga');
      break;
  }
  confirm({
    title: t('Ambiente protegido · {0}', environment.name || t('Ambiente ativo')),
    description,
    label,
    action,
  });
}
