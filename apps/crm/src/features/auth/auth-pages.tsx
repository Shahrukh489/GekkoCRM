import { useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/common/form';
import { LogoIcon } from '@/components/common/logo';
import { useAuth } from '@/hooks/use-auth';
import { supabase, supabaseConfigured } from '@/lib/supabase';

function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-8 shadow-sm">
        <LogoIcon className="mb-6 size-9" />
        <h1 className="text-lg font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-svh items-center justify-center" aria-busy="true">
      <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Loading" />
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, profile, loading, signOut } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (!profile) return <FullPageSpinner />;
  if (!profile.is_active) {
    return (
      <AuthCard title="Access disabled" subtitle="Your CRM access has been turned off. Contact an administrator.">
        <Button variant="outline" className="w-full" onClick={() => signOut()}>Sign out</Button>
      </AuthCard>
    );
  }
  return <>{children}</>;
}

export function LoginPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session) return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message);
      else navigate((location.state as { from?: string } | null)?.from ?? '/', { replace: true });
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/set-password` });
      if (error) setError(error.message);
      else toast.success('If that email has access, a reset link is on its way.');
    }
    setBusy(false);
  }

  return (
    <AuthCard title={mode === 'login' ? 'Sign in to GekkoAI CRM' : 'Reset your password'}
      subtitle={mode === 'login' ? 'Access is by invitation only.' : 'We will email you a secure link.'}>
      {!supabaseConfigured && (
        <p role="alert" className="mb-4 flex gap-2 rounded-md bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          <ShieldAlert className="size-4 shrink-0" /> Supabase is not configured. Copy apps/crm/.env.example to .env.local.
        </p>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {mode === 'login' && (
          <Field label="Password" htmlFor="password">
            <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} {mode === 'login' ? 'Sign in' : 'Send reset link'}
        </Button>
        <button type="button" className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
          onClick={() => { setMode(mode === 'login' ? 'reset' : 'login'); setError(null); }}>
          {mode === 'login' ? 'Forgot your password?' : 'Back to sign in'}
        </button>
      </form>
    </AuthCard>
  );
}

/** Landing page for invitation and password-reset links. */
export function SetPasswordPage() {
  const { session, profile, loading, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <FullPageSpinner />;
  if (!session) {
    return (
      <AuthCard title="Link expired" subtitle="This invitation or reset link is invalid or has expired. Ask an administrator for a new one.">
        <Button className="w-full" onClick={() => navigate('/login')}>Go to sign in</Button>
      </AuthCard>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 10) return setError('Use at least 10 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (!error && name.trim() && profile) {
      await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', profile.id);
      await refreshProfile();
    }
    setBusy(false);
    if (error) return setError(error.message);
    toast.success('Password saved');
    navigate('/', { replace: true });
  }

  return (
    <AuthCard title="Set your password" subtitle={session.user.email}>
      <form onSubmit={onSubmit} className="space-y-4">
        {!profile?.full_name && (
          <Field label="Your name" htmlFor="name">
            <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label="New password" htmlFor="pw" hint="At least 10 characters.">
          <Input id="pw" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password" htmlFor="pw2">
          <Input id="pw2" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save password</Button>
      </form>
    </AuthCard>
  );
}
