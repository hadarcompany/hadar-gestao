"use client";

import { clearLookups } from "@/lib/lookup-client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AuthUser } from "@/types/auth";

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  profileError: string | null;
  retryProfile: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const retryRef = useRef<() => void>(() => {});
  const supabaseRef = useRef(createSupabaseBrowserClient());
  const supabase = supabaseRef.current;

  useEffect(() => {
    let alive = true, identity: string | null = null, generation = 0, sessionEventSeen = false;
    let pending: { generation: number; promise: Promise<void> } | null = null;
    const controllers = new Set<AbortController>();
    function loadProfile(version = generation) {
      if (pending?.generation === version) return pending.promise;
      const controller = new AbortController(); controllers.add(controller);
      const promise = (async () => {
        try {
          const response = await fetch("/api/users/me", { cache: "no-store", signal: controller.signal });
          if (!alive || version !== generation) return;
          if (response.status === 401) { setUser(null); await supabase.auth.signOut(); return; }
          if (!response.ok) throw new Error();
          const me = await response.json();
          if (!alive || version !== generation) return;
          // The canonical id and permissions come from the server, never the
          // stale prisma_id/role in JWT metadata. This also prevents two loads
          // of every page (first with the old id, then with the current id).
          setUser(me); setProfileError(null);
        } catch {
          if (alive && version === generation && !controller.signal.aborted) setProfileError("Confira sua conexão e tente novamente.");
        } finally {
          controllers.delete(controller);
          if (pending?.generation === version) pending = null;
          if (alive && version === generation) setIsLoading(false);
        }
      })();
      pending = { generation: version, promise }; return promise;
    }
    function receiveSession(sessionUser: { id: string } | null) {
      if (!alive) return;
      if (!sessionUser) {
        generation++; identity = null; clearLookups(); setUser(null); setProfileError(null); setIsLoading(false); return;
      }
      if (identity !== sessionUser.id) {
        generation++; identity = sessionUser.id; clearLookups(); setUser(null); setProfileError(null); setIsLoading(true);
      }
      void loadProfile();
    }
    retryRef.current = () => {
      setProfileError(null); setIsLoading(true);
      if (identity) void loadProfile();
      else supabase.auth.getSession().then(({data:{session}})=>receiveSession(session?.user || null)).catch(()=>{if(alive){setProfileError("Confira sua conexão e tente novamente.");setIsLoading(false);}});
    };
    supabase.auth.getSession().then(({ data: { session } }) => { if (!sessionEventSeen) receiveSession(session?.user || null); }).catch(() => { if (alive) { setProfileError("Confira sua conexão e tente novamente."); setIsLoading(false); } });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { sessionEventSeen = true; receiveSession(session?.user || null); });
    return () => { alive = false; generation++; controllers.forEach(controller => controller.abort()); subscription.unsubscribe(); };
  }, [supabase]);

  const signOut = async () => {
    await supabase.auth.signOut();
    window.location.href = "/login";
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, profileError, retryProfile: () => retryRef.current(), signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
