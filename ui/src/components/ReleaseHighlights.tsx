import {
  ArrowRight,
  Braces,
  Columns2,
  GitCompareArrows,
  History,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { t } from '../lib/i18n';
import { Dialog } from './ui/dialog';
import { Button } from './ui/button';

const release = '2.5.0';
const seenKey = 'fedexe.highlights.seen';

export function shouldShowHighlights(version: string) {
  if (version !== release) return false;
  try {
    return localStorage.getItem(seenKey) !== release;
  } catch {
    return false;
  }
}

export function ReleaseHighlights({ version, onClose }: { version: string; onClose: () => void }) {
  function dismiss() {
    if (version === release) {
      try {
        localStorage.setItem(seenKey, release);
      } catch {
        /* Optional preference */
      }
    }
    onClose();
  }
  const features = [
    [Zap, t('Envie requisições em paralelo e cancele cada envio na própria aba.')],
    [ShieldCheck, t('Ative a proteção de um ambiente para confirmar operações de escrita.')],
    [GitCompareArrows, t('Compare respostas JSON e fixe uma referência entre envios.')],
    [History, t('Retome os rascunhos recuperados após uma interrupção.')],
    [Braces, t('Crie testes, variáveis e extrações a partir de um campo JSON.')],
    [Columns2, t('Em janelas largas, veja a requisição e a resposta lado a lado.')],
  ] as const;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
      className="release-highlights"
      title={t('Novidades do Fedexe API {0}', release)}
      description={version === release ? t('Novidades') : t('Prévia da próxima versão')}
    >
      <ul>
        {features.map(([Icon, text]) => (
          <li key={text}>
            <span>
              <Icon size={17} />
            </span>
            {text}
          </li>
        ))}
      </ul>
      <div className="dialog-footer">
        <Button onClick={dismiss}>
          {t('Começar a usar')}
          <ArrowRight size={15} />
        </Button>
      </div>
    </Dialog>
  );
}
