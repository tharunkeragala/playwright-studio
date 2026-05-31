import React, { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppContext } from '../App';
import axios from 'axios';

export default function Dashboard() {
  const { API, stats, suites, wsMessages, activeRun } = useContext(AppContext);
  const [recentRuns, setRecentRuns] = useState([]);

  useEffect(() => {
    (async () => {
      try {
        const tests = await axios.get(`${API}/api/tests`);
        const runPromises = tests.data.slice(0, 5).map(t =>
          axios.get(`${API}/api/tests/${t.id}/runs`).then(r => r.data[0] ? { ...r.data[0], testName: t.name } : null)
        );
        const runs = (await Promise.all(runPromises)).filter(Boolean);
        setRecentRuns(runs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 8));
      } catch (e) {}
    })();
  }, [API, stats]);

  const liveMessages = wsMessages.slice(-6).reverse();
  const passRate = stats.total_runs > 0 ? Math.round((stats.passed_runs / stats.total_runs) * 100) : 0;

  return (
    <div className="page">
      <div className="page-header" style={{ paddingBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="page-title">Dashboard</div>
            <div className="page-sub">Overview of your test automation</div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Link to="/editor" className="btn btn-secondary">+ New Test</Link>
            <Link to="/runner" className="btn btn-primary">⚡ Run Tests</Link>
          </div>
        </div>
      </div>

      <div className="page-body">
        {/* Stats */}
        <div className="grid-4" style={{ marginBottom: 20 }}>
          <div className="stat-card accent">
            <div className="stat-val">{stats.total_tests || 0}</div>
            <div className="stat-lbl">Total Tests</div>
            <div className="stat-icon">✦</div>
          </div>
          <div className="stat-card green">
            <div className="stat-val" style={{ color: 'var(--green)' }}>{stats.passed_runs || 0}</div>
            <div className="stat-lbl">Passed Runs</div>
            <div className="stat-icon">✓</div>
          </div>
          <div className="stat-card red">
            <div className="stat-val" style={{ color: 'var(--red)' }}>{stats.failed_runs || 0}</div>
            <div className="stat-lbl">Failed Runs</div>
            <div className="stat-icon">✗</div>
          </div>
          <div className="stat-card yellow">
            <div className="stat-val" style={{ color: 'var(--yellow)' }}>{passRate}%</div>
            <div className="stat-lbl">Pass Rate</div>
            <div className="stat-icon">◈</div>
          </div>
        </div>

        <div className="grid-2" style={{ gap: 16 }}>
          {/* Recent Runs */}
          <div className="card" style={{ minHeight: 260 }}>
            <div className="card-header">
              <span className="card-title">Recent Runs</span>
              <Link to="/runner" style={{ fontSize: 12, color: 'var(--accent)', textDecoration: 'none' }}>View all →</Link>
            </div>
            {recentRuns.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">⚡</div>
                <div className="empty-title">No runs yet</div>
                <div className="empty-sub">Run a test to see results here</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {recentRuns.map(run => (
                  <div key={run.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: 'var(--bg3)', borderRadius: 6 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{run.testName}</div>
                      <div style={{ fontSize: 11, color: 'var(--text3)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                        {run.duration_ms ? `${run.duration_ms}ms` : '—'} · {new Date(run.created_at).toLocaleTimeString()}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span className={`badge badge-${run.status}`}>{run.status}</span>
                      <Link to={`/preview/${run.id}`} className="btn btn-sm btn-secondary">View</Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Suites + Live Activity */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <div className="card-header">
                <span className="card-title">Test Suites</span>
                <Link to="/suites" style={{ fontSize: 12, color: 'var(--accent)', textDecoration: 'none' }}>Manage →</Link>
              </div>
              {suites.length === 0 ? (
                <div style={{ color: 'var(--text3)', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>No suites yet</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {suites.slice(0, 5).map(s => (
                    <div key={s.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: 'var(--bg3)', borderRadius: 6 }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{s.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text3)' }}>{s.test_count} test{s.test_count !== 1 ? 's' : ''}</div>
                      </div>
                      <Link to="/suites" className="btn btn-sm btn-secondary">Open</Link>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Activity */}
            <div className="card">
              <div className="card-header">
                <span className="card-title">Live Activity</span>
                {activeRun && <span className="badge badge-running">Live</span>}
              </div>
              {liveMessages.length === 0 ? (
                <div style={{ color: 'var(--text3)', fontSize: 12, fontFamily: 'var(--font-mono)', textAlign: 'center', padding: '10px 0' }}>
                  Waiting for activity...
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {liveMessages.map((msg, i) => (
                    <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '5px 8px', background: 'var(--bg)', borderRadius: 4, fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                      <span style={{ color: msg.type.includes('failed') ? 'var(--red)' : msg.type.includes('started') ? 'var(--blue)' : 'var(--green)', flexShrink: 0 }}>
                        {msg.type.includes('failed') ? '✗' : msg.type.includes('started') ? '▶' : '✓'}
                      </span>
                      <span style={{ color: 'var(--text2)' }}>{msg.type.replace(/_/g, ' ')}</span>
                      {msg.stepNum && <span style={{ color: 'var(--text3)' }}>step {msg.stepNum}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
