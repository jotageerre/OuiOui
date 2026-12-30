// Estado global de autenticación: mantiene la sesión de Supabase sincronizada
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import * as Linking from 'expo-linking';
import { parseRecoveryLink } from '@/lib/recovery';
import { getRecoveryUrl } from '@/lib/recovery-inbox';
import { abandonRecovery } from '@/lib/recovery-session';
import { supabase } from '@/lib/supabase';

interface AuthState {
  session: Session | null;
  loading: boolean; // true hasta leer la sesión guardada en el dispositivo
}

const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Recupera la sesión persistida al abrir la app. Una recuperación de contraseña que se dejó
    // a medias no abre la cuenta: se cierra esa sesión (salvo que la app se abra con un enlace nuevo).
    (async () => {
      const initial = getRecoveryUrl() ?? (await Linking.getInitialURL().catch(() => null));
      if (parseRecoveryLink(initial).kind === 'none') await abandonRecovery();
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
      setLoading(false);
    })();
    // Escucha login, logout y refresco de token
    const { data } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (__DEV__) console.log('[auth] evento', event, { hasSession: !!newSession }); // sin tokens
      setSession(newSession);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={{ session, loading }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
