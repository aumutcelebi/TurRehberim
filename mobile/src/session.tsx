import * as SecureStore from 'expo-secure-store';
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';

export type Session =
  | { role: 'guide'; token: string; name: string }
  | { role: 'tourist'; token: string; name: string; tourId: string }
  | null;

type Ctx = { session: Session; ready: boolean; setSession: (s: Session) => Promise<void> };

const SessionContext = createContext<Ctx>({ session: null, ready: false, setSession: async () => {} });
const KEY = 'tur-rehberim-session';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setState] = useState<Session>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((raw) => raw && setState(JSON.parse(raw)))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const setSession = useCallback(async (s: Session) => {
    setState(s);
    if (s) await SecureStore.setItemAsync(KEY, JSON.stringify(s));
    else await SecureStore.deleteItemAsync(KEY);
  }, []);

  return <SessionContext.Provider value={{ session, ready, setSession }}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
