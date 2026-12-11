"use client";

import { clearLookups } from "@/lib/lookup-client";

import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AuthUser } from "@/types/auth";
import type { Session } from "@supabase/supabase-js";
import { AuthUnavailableError, temporaryAuthFailure, verifiedProfile } from "@/lib/auth-session";

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  profileError: string | null;
  retryProfile: () => void;
  refreshProfile: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const retryRef = useRef<() => void>(() => {});
  const refreshRef = useRef<() => void>(() => {});
  const refreshProfile = useCallback(() => refreshRef.current(), []);
  const supabaseRef = useRef(createSupabaseBrowserClient());
  const supabase = supabaseRef.current;

  useEffect(() => {
    let alive = true, identity: string | null = null, token: string | null = null, generation = 0, sessionEventSeen = false;
    let pending: { generation: number; promise: Promise<void> } | null = null;
    const controllers = new Set<AbortController>();
    function loadProfile(version = generation) {
      if (pending?.generation === version) return pending.promise;
      const controller = new AbortController(); controllers.add(controller);
      const promise = (async () => {
        try {
          const result = await verifiedProfile<AuthUser>(
            () => fetch("/api/users/me", { cache: "no-store", signal: controller.signal }),
            async () => {
              const { data, error } = await supabase.auth.getUser();
              if (error && temporaryAuthFailure(error)) throw new AuthUnavailableError();
              return !error && !!data.user;
            },
          );
          if (!alive || version !== generation) return;
          if (result.signedOut) { await supabase.auth.signOut({ scope: "local" }); return; }
          // The canonical id and permissions come from the server, never the
          // stale prisma_id/role in JWT metadata. This also prevents two loads
          // of every page (first with the old id, then with the current id).
          setUser(result.profile); setProfileError(null);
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
    function receiveSession(session: Session | null) {
      if (!alive) return;
      if (!session) {
        generation++; identity = null; token = null; clearLookups(); setUser(null); setProfileError(null); setIsLoading(false); return;
      }
      const changedUser = identity !== session.user.id;
      if (changedUser || token !== session.access_token) {
        generation++; identity = session.user.id; token = session.access_token;
        controllers.forEach(controller => controller.abort());
        if (changedUser) { clearLookups(); setUser(null); setProfileError(null); setIsLoading(true); }
      }
      void loadProfile();
    }
    retryRef.current = () => {
      setProfileError(null); setIsLoading(true);
      if (identity) void loadProfile();
      else supabase.auth.getSession().then(({data:{session},error})=>{ if (error && temporaryAuthFailure(error)) throw error; receiveSession(session); }).catch(()=>{if(alive){setProfileError("Confira sua conexão e tente novamente.");setIsLoading(false);}});
    };
    refreshRef.current = () => { if (identity) void loadProfile(); };
    supabase.auth.getSession().then(({ data: { session }, error }) => { if (error && temporaryAuthFailure(error)) throw error; if (!sessionEventSeen) receiveSession(session); }).catch(() => { if (alive) { setProfileError("Confira sua conexão e tente novamente."); setIsLoading(false); } });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { sessionEventSeen = true; receiveSession(session); });
    return () => { alive = false; generation++; controllers.forEach(controller => controller.abort()); subscription.unsubscribe(); };
  }, [supabase]);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) { setProfileError("Não foi possível sair agora. Confira sua conexão e tente novamente."); return; }
    window.location.href = "/login";
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, profileError, retryProfile: () => retryRef.current(), refreshProfile, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
