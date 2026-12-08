import { useCallback, useEffect, useState } from 'react';
import { logout, probeRole, refreshCsrf } from './api/auth';
import { listApprovals } from './api/approvals';
import type { Role } from './types';
import { Login } from './pages/Login';
import { Agents } from './pages/Agents';
import { Approvals } from './pages/Approvals';
import { TokenPlayground } from './pages/TokenPlayground';

type Tab = 'agents' | 'approvals' | 'token';

export default function App() {
  const [role, setRole] = useState<Role | null>(null);
  const [tab, setTab] = useState<Tab>('agents');
  const [signingOut, setSigningOut] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const refreshRole = useCallback(async () => {
    const next = await probeRole();
    if (next !== 'none') {
      // A page refresh drops the in-memory token even though the session lives on.
      try {
        await refreshCsrf();
      } catch {
        // Non-fatal: registering an agent will surface a clear error.
      }
    }
    setRole(next);
    setTab(next === 'admin' ? 'agents' : 'approvals');
  }, []);

  useEffect(() => {
    void refreshRole();
  }, [refreshRole]);

  // Show how many approvals are waiting without opening the tab.
  useEffect(() => {
    if (role === null || role === 'none') {
      setPendingCount(0);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const pending = await listApprovals('PENDING');
        if (active) setPendingCount(pending.length);
      } catch {
        // Non-fatal: the Approvals tab surfaces the real error.
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 5000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [role]);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setRole('none');
      setSigningOut(false);
    }
  };

  if (role === null) {
    return <div className="app-loading">Loading…</div>;
  }

  if (role === 'none') {
    return <Login onSuccess={() => void refreshRole()} />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">AG</span>
          <div>
            <strong>AgentGate</strong>
            <span className="muted small"> · {role}</span>
          </div>
        </div>

        <nav className="tabs">
          {role === 'admin' && (
            <button
              className={tab === 'agents' ? 'active' : ''}
              onClick={() => setTab('agents')}
            >
              Agents
            </button>
          )}
          <button
            className={tab === 'approvals' ? 'active' : ''}
            onClick={() => setTab('approvals')}
          >
            Approvals
            {pendingCount > 0 && <span className="tab-badge">{pendingCount}</span>}
          </button>
          <button
            className={tab === 'token' ? 'active' : ''}
            onClick={() => setTab('token')}
          >
            Token playground
          </button>
        </nav>

        <button className="ghost" onClick={() => void handleLogout()} disabled={signingOut}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </header>

      <main>
        {tab === 'agents' && role === 'admin' && <Agents />}
        {tab === 'approvals' && <Approvals role={role} />}
        {tab === 'token' && <TokenPlayground />}
      </main>
    </div>
  );
}
