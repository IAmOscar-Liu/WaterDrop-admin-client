import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import type { Account } from "@/lib/types";
import { api } from "@/lib/api";
import { queryClient } from "@/lib/query";

let snapshot: { ready: boolean; user: Account | null } = {
  ready: false,
  user: null,
};
const listeners = new Set<() => void>();
const update = (next: typeof snapshot) => {
  snapshot = next;
  listeners.forEach((listener) => listener());
};
api.onExpired = () => {
  update({ ready: true, user: null });
  queryClient.clear();
};
api.onRefreshed = (user) => update({ ready: true, user });
let restore: Promise<void> | undefined;
function restoreSession() {
  if (restore) return restore;
  const epoch = api.epoch;
  restore = api
    .refresh()
    .then((user) => {
      if (api.epoch === epoch) update({ ready: true, user });
    })
    .catch(() => {
      if (api.epoch === epoch) update({ ready: true, user: null });
    });
  return restore;
}
const AuthContext = createContext({
  ...snapshot,
  login: async (_email: string, _password: string) => {},
  logout: async () => {},
});
export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => snapshot,
  );
  useEffect(() => {
    void restoreSession();
  }, []);
  return (
    <AuthContext.Provider
      value={{
        ...session,
        login: async (email, password) => {
          const user = await api.login(email, password);
          queryClient.clear();
          update({ ready: true, user });
        },
        logout: async () => {
          await api.logout();
          queryClient.clear();
          update({ ready: true, user: null });
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
