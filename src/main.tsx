import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Session } from '@supabase/supabase-js';
import App from './App.tsx';
import AuthScreen from './components/AuthScreen.tsx';
import { supabase } from './lib/supabase';
import './index.css';

function Root() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) { setSession(data.session); setReady(true); }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setReady(true);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  if (!ready) return <div className="flex min-h-screen items-center justify-center bg-[#171A23] text-[#F0EEE9]">Loading NEXORA AI…</div>;
  if (!session) return <AuthScreen />;

  return (
    <>
      <App />
      <button type="button" onClick={() => void supabase.auth.signOut()}
        className="fixed right-4 bottom-4 z-[100] rounded-lg border border-[#F0EEE9]/15 bg-[#252B36] px-3 py-2 text-xs font-medium text-[#F0EEE9] shadow-lg hover:border-[#C6A66B]/60">
        Sign out
      </button>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
