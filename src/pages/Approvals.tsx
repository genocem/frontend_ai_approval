import { useCallback, useEffect, useState } from 'react';
import {
  createApproval,
  decideApproval,
  listApprovals,
  type ApprovalDecision,
} from '../api/approvals';
import { listAgents } from '../api/agents';
import type { ApprovalResponse, ApprovalStatus, AgentView } from '../types';

type Filter = 'ALL' | ApprovalStatus;
type Role = 'admin' | 'approver';

const ACTIONS = ['file.create', 'file.edit', 'file.delete'];
const FILTERS: Filter[] = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'];

function formatTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusBadge(status: ApprovalStatus) {
  const label = status.toLowerCase();
  return <span className={`badge badge-${label}`}>{status}</span>;
}

export function Approvals({ role }: { role: Role }) {
  const [filter, setFilter] = useState<Filter>('PENDING');
  const [approvals, setApprovals] = useState<ApprovalResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [agents, setAgents] = useState<AgentView[]>([]);
  const [raise, setRaise] = useState({
    agentId: '',
    action: 'file.delete',
    resourceId: '',
    description: '',
  });
  const [raising, setRaising] = useState(false);
  const [raiseError, setRaiseError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setApprovals(await listApprovals(filter));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load approvals.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll so approvals raised by the agent (or the bot) appear live.
  useEffect(() => {
    const id = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (role !== 'admin') return;
    listAgents()
      .then((list) => {
        setAgents(list);
        setRaise((prev) => {
          if (prev.agentId) return prev;
          const active = list.find((agent) => !agent.revoked);
          return active ? { ...prev, agentId: active.id } : prev;
        });
      })
      .catch(() => {});
  }, [role]);

  const decide = async (id: string, decision: ApprovalDecision) => {
    setBusyId(id);
    setError(null);
    try {
      await decideApproval(id, decision);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed.');
    } finally {
      setBusyId(null);
    }
  };

  const submitRaise = async () => {
    setRaiseError(null);
    if (!raise.agentId) {
      setRaiseError('Choose an agent.');
      return;
    }
    if (!raise.action.trim() || !raise.resourceId.trim()) {
      setRaiseError('Action and resource are required.');
      return;
    }
    setRaising(true);
    try {
      await createApproval({
        agentId: raise.agentId,
        action: raise.action,
        resourceId: raise.resourceId.trim(),
        description: raise.description.trim(),
      });
      setRaise((prev) => ({ ...prev, resourceId: '', description: '' }));
      setFilter('PENDING');
    } catch (err) {
      setRaiseError(err instanceof Error ? err.message : 'Failed to raise approval.');
    } finally {
      setRaising(false);
    }
  };

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h2>Approvals</h2>
          <p className="muted">
            Human-in-the-loop decisions for sensitive agent actions.
          </p>
        </div>
      </header>

      <div className="filter-tabs">
        {FILTERS.map((option) => (
          <button
            key={option}
            className={filter === option ? 'active' : ''}
            onClick={() => setFilter(option)}
          >
            {option}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}

      {role === 'admin' && (
        <div className="card">
          <h3>Raise a demo approval</h3>
          <p className="muted small">
            Simulate an agent requesting a sensitive action (no bot needed).
          </p>
          <label>
            Agent
            <select
              value={raise.agentId}
              onChange={(e) => setRaise((prev) => ({ ...prev, agentId: e.target.value }))}
            >
              <option value="">Select an agent…</option>
              {agents
                .filter((agent) => !agent.revoked)
                .map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Action
            <select
              value={raise.action}
              onChange={(e) => setRaise((prev) => ({ ...prev, action: e.target.value }))}
            >
              {ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>
          </label>
          <label>
            Resource
            <input
              value={raise.resourceId}
              onChange={(e) => setRaise((prev) => ({ ...prev, resourceId: e.target.value }))}
              placeholder="e.g. notes/secret.txt"
              autoComplete="off"
            />
          </label>
          <label>
            Description
            <input
              value={raise.description}
              onChange={(e) => setRaise((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Delete a sensitive file"
              autoComplete="off"
            />
          </label>
          {raiseError && <p className="error">{raiseError}</p>}
          <button className="primary" onClick={() => void submitRaise()} disabled={raising}>
            {raising ? 'Raising…' : 'Raise approval'}
          </button>
        </div>
      )}

      <div className="approval-list">
        {loading && approvals.length === 0 ? (
          <p className="muted">Loading…</p>
        ) : approvals.length === 0 ? (
          <p className="muted">No {filter === 'ALL' ? '' : filter.toLowerCase() + ' '}approvals.</p>
        ) : (
          approvals.map((approval) => (
            <div key={approval.id} className="card approval-card">
              <div className="approval-head">
                {statusBadge(approval.status)}
                <code>{approval.action}</code>
                <span className="muted small">on</span>
                <code>{approval.resourceId}</code>
              </div>

              {approval.description && <p className="muted">{approval.description}</p>}

              <div className="approval-meta">
                <span>
                  Agent{' '}
                  <strong>{approval.agentName || `${approval.agentId.slice(0, 8)}…`}</strong>
                </span>
                <span>Requested {formatTime(approval.createdAt)}</span>
                {approval.decidedBy && (
                  <span>
                    {approval.status} by <strong>{approval.decidedBy}</strong> at{' '}
                    {formatTime(approval.decidedAt)}
                  </span>
                )}
              </div>

              {approval.status === 'PENDING' && (
                <div className="approval-actions">
                  <button
                    className="approve"
                    onClick={() => void decide(approval.id, 'APPROVED')}
                    disabled={busyId === approval.id}
                  >
                    Approve
                  </button>
                  <button
                    className="danger"
                    onClick={() => void decide(approval.id, 'REJECTED')}
                    disabled={busyId === approval.id}
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
