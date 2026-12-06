import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler } from '../api.js';

const SessionContext = createContext(null);

function loginURL() {
  const next = window.location.pathname + window.location.search;
  return `/admin/login?next=${encodeURIComponent(next)}`;
}

// Loads the logged in user (/api/profile) and the server config (/api/config).
// A 401 or 403 from /api/profile, or a lost session later, sends the browser to the login page.
export function SessionProvider({ children }) {
  const [state, setState] = useState({ loading: true, error: '', profile: null, config: null });

  const load = useCallback(async () => {
    try {
      const profile = await api('/api/profile');
      const config = await api('/api/config');
      setState({ loading: false, error: '', profile, config });
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        window.location.assign(loginURL());
        return;
      }
      setState({ loading: false, error: err.message, profile: null, config: null });
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => window.location.assign(loginURL()));
    load();
    return () => setUnauthorizedHandler(null);
  }, [load]);

  const value = useMemo(() => {
    const perms = state.profile?.user_role?.permissions || [];
    const listPerms = state.profile?.list_role?.lists || [];
    // can() is true when the user has any of the permissions. "campaigns:*" matches a prefix.
    const can = (...wanted) => wanted.some((p) => (p.endsWith('*') ? perms.some((x) => x.startsWith(p.slice(0, -1))) : perms.includes(p)));
    const listPerm = (id, perm) => listPerms.some((l) => l.id === Number(id) && (l.permissions || []).includes(perm));
    return {
      ...state,
      reload: load,
      can,
      canManageList: (id) => can('lists:manage_all') || listPerm(id, 'list:manage'),
      canGetList: (id) => can('lists:get_all', 'lists:manage_all') || listPerm(id, 'list:get') || listPerm(id, 'list:manage'),
    };
  }, [state, load]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
