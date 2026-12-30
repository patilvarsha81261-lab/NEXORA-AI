import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

export default function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({ email: email.trim(), password });
        if (authError) throw authError;
        if (data.session) setMessage('Account created. Opening your private workspace…');
        else { setMessage('Account created. Check your email to confirm it, then sign in.'); setMode('signin'); }
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#171A23] px-4 py-10 text-[#F0EEE9]">
      <section className="w-full max-w-md rounded-2xl border border-[#F0EEE9]/10 bg-[#202530] p-7 shadow-2xl">
        <div className="mb-7">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#C6A66B]">NEXORA AI</p>
          <h1 className="mt-3 text-2xl font-semibold">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
          <p className="mt-2 text-sm text-[#A6B5C5]">Sign in to access your private conversations and settings.</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm text-[#D8DDE5]">Email
            <input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className="mt-2 w-full rounded-lg border border-[#F0EEE9]/15 bg-[#171A23] px-3 py-3 outline-none focus:border-[#C6A66B]" />
          </label>
          <label className="block text-sm text-[#D8DDE5]">Password
            <input type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={6} required value={password} onChange={e => setPassword(e.target.value)} className="mt-2 w-full rounded-lg border border-[#F0EEE9]/15 bg-[#171A23] px-3 py-3 outline-none focus:border-[#C6A66B]" />
          </label>
          {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
          {message && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-200">{message}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-[#C6A66B] px-4 py-3 font-semibold text-[#171A23] disabled:opacity-60">{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        </form>
        <p className="mt-6 text-center text-sm text-[#A6B5C5]">
          {mode === 'signin' ? 'New to NEXORA AI?' : 'Already have an account?'}{' '}
          <button type="button" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setMessage(''); }} className="font-semibold text-[#E5CDA4] hover:underline">{mode === 'signin' ? 'Create account' : 'Sign in'}</button>
        </p>
      </section>
    </main>
  );
}
