import { useState, type FormEvent } from 'react';
import { AlertTriangle, UserPlus } from 'lucide-react';
import type { SupportedLocale } from '../../../../shared/enums.ts';
import type { Messages } from '../../../i18n/index.ts';
import { useAuth } from '../auth-context.tsx';

export function RegisterPage({
  t,
  locale,
  onSwitchToLogin,
}: {
  t: Messages;
  locale: SupportedLocale;
  onSwitchToLogin: () => void;
}) {
  const { configured, registerEmail, authError, clearError } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorMessage = localError ?? authError;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    setLocalError(null);
    if (!email.includes('@')) {
      setLocalError(t.auth.errors.invalidEmail);
      return;
    }
    if (password.length < 8) {
      setLocalError(t.auth.errors.weakPassword);
      return;
    }
    setSubmitting(true);
    try {
      await registerEmail({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        preferredLocale: locale,
      });
    } catch {
      setLocalError(t.auth.errors.generic);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mx-auto max-w-md rounded-md border border-border-subtle bg-surface-card p-6">
      <div className="flex items-center gap-2.5 text-civic-navy">
        <UserPlus className="h-5 w-5" aria-hidden="true" />
        <h1 className="text-base font-semibold">{t.auth.registerTitle}</h1>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{t.auth.registerSubtitle}</p>

      {!configured ? (
        <div
          role="note"
          className="mt-4 flex items-start gap-2.5 rounded border border-provenance-border bg-provenance-bg px-3 py-2.5 text-xs text-provenance-ink"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t.auth.notConfiguredTitle}</p>
            <p className="mt-0.5 leading-relaxed">{t.auth.notConfiguredBody}</p>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          {errorMessage}
        </div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
        <div>
          <label htmlFor="register-name" className="block text-xs font-medium text-ink-primary">
            {t.auth.fullName}
          </label>
          <input
            id="register-name"
            type="text"
            required
            disabled={!configured || submitting}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1 w-full rounded border border-border-subtle bg-white px-3 py-2 text-sm text-ink-primary focus:border-water-teal disabled:bg-slate-100"
          />
        </div>

        <div>
          <label htmlFor="register-email" className="block text-xs font-medium text-ink-primary">
            {t.auth.email}
          </label>
          <input
            id="register-email"
            type="email"
            required
            autoComplete="email"
            disabled={!configured || submitting}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-border-subtle bg-white px-3 py-2 text-sm text-ink-primary focus:border-water-teal disabled:bg-slate-100"
          />
        </div>

        <div>
          <label htmlFor="register-password" className="block text-xs font-medium text-ink-primary">
            {t.auth.password}
          </label>
          <input
            id="register-password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            disabled={!configured || submitting}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border border-border-subtle bg-white px-3 py-2 text-sm text-ink-primary focus:border-water-teal disabled:bg-slate-100"
          />
          <p className="mt-1 text-[11px] text-ink-muted">{t.auth.passwordHint}</p>
        </div>

        <button
          type="submit"
          disabled={!configured || submitting}
          className="w-full rounded bg-civic-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-civic-slate disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t.auth.submitRegister}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-ink-muted">
        {t.auth.haveAccount}{' '}
        <button
          type="button"
          onClick={onSwitchToLogin}
          className="font-semibold text-water-teal hover:underline"
        >
          {t.nav.signIn}
        </button>
      </p>
    </section>
  );
}
