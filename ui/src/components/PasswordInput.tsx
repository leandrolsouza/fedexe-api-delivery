import { useId, useState, type ComponentPropsWithoutRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { t } from '../lib/i18n';

export function PasswordInput({
  label,
  ...props
}: Omit<ComponentPropsWithoutRef<'input'>, 'id' | 'type'> & { label: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const action = visible ? t('Ocultar valor') : t('Mostrar valor');
  return (
    <div className="field-label">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input {...props} id={id} type={visible ? 'text' : 'password'} />
        <button
          type="button"
          className="inline-icon"
          aria-label={action}
          aria-controls={id}
          title={action}
          disabled={props.disabled}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
    </div>
  );
}
