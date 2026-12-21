import { useState, type FormEvent } from 'react';
import { AlertTriangle, Lock } from 'lucide-react';
import type { Messages } from '../../../i18n/index.ts';
import { useAuth } from '../auth-context.tsx';

export function LoginPage({
  t,
  onSwitchToRegister,
}: {
  t: Messages;
  onSwitchToRegister: () => void;
}) {
  const { configured, signInEmail, signInGoogle, authError, clearError } = useAuth();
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
    setSubmitting(true);
    try {
      await signInEmail(email.trim(), password);
    } catch {
      setLocalError(t.auth.errors.generic);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    clearError();
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInGoogle();
    } catch {
      setLocalError(t.auth.errors.generic);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mx-auto max-w-md rounded-md border border-border-subtle bg-surface-card p-6">
      <div className="flex items-center gap-2.5 text-civic-navy">
        <Lock className="h-5 w-5" aria-hidden="true" />
        <h1 className="text-base font-semibold">{t.auth.loginTitle}</h1>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{t.auth.loginSubtitle}</p>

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
          <label htmlFor="login-email" className="block text-xs font-medium text-ink-primary">
            {t.auth.email}
          </label>
          <input
            id="login-email"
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
          <label htmlFor="login-password" className="block text-xs font-medium text-ink-primary">
            {t.auth.password}
          </label>
          <input
            id="login-password"
            type="password"
            required
            autoComplete="current-password"
            disabled={!configured || submitting}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border border-border-subtle bg-white px-3 py-2 text-sm text-ink-primary focus:border-water-teal disabled:bg-slate-100"
          />
        </div>

        <button
          type="submit"
          disabled={!configured || submitting}
          className="w-full rounded bg-civic-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-civic-slate disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t.auth.submitLogin}
        </button>
      </form>

      <button
        type="button"
        disabled={!configured || submitting}
        onClick={() => void handleGoogle()}
        className="mt-3 w-full rounded border border-border-subtle bg-white px-4 py-2 text-sm font-medium text-ink-primary transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {t.auth.googleSignIn}
      </button>

      <p className="mt-4 text-center text-xs text-ink-muted">
        {t.auth.noAccount}{' '}
        <button
          type="button"
          onClick={onSwitchToRegister}
          className="font-semibold text-water-teal hover:underline"
        >
          {t.nav.register}
        </button>
      </p>
    </section>
  );
}
