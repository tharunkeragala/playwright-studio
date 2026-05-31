import React, { useContext, useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { AppContext } from '../App';
import axios from 'axios';

const ACTION_ICONS = {
  navigate: '🌐',
  click: '👆',
  fill: '✏️',
  type: '⌨️',
  waitForSelector: '⏳',
  assertTitle: '🔍',
  screenshot: '📷',
  wait: '⏱️',
  selectOption: '📋',
  check: '☑️',
  custom: '⚙️',
};

export default function PreviewPanel() {
  const { runId } = useParams();
  const navigate = useNavigate();
  const { API } = useContext(AppContext);

  const [run, setRun] = useState(null);
  const [steps, setSteps] = useState([]);
  const [selectedStep, setSelectedStep] = useState(null);
  const [testCase, setTestCase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recentRuns, setRecentRuns] = useState([]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        if (runId) {
          const r = await axios.get(`${API}/api/runs/${runId}`);
          setRun(r.data.run);
          setSteps(r.data.steps);
          if (r.data.steps.length > 0) setSelectedStep(r.data.steps[0]);
          if (r.data.run?.test_case_id) {
            const tc = await axios.get(`${API}/api/tests/${r.data.run.test_case_id}`);
            setTestCase(tc.data);
            const runs = await axios.get(`${API}/api/tests/${r.data.run.test_case_id}/runs`);
            setRecentRuns(runs.data.slice(0, 8));
          }
        } else {
          // Load all recent runs
          const tests = await axios.get(`${API}/api/tests`);
          const allRuns = [];
          for (const t of tests.data.slice(0, 10)) {
            const runs = await axios.get(`${API}/api/tests/${t.id}/runs`);
            runs.data.forEach(r => allRuns.push({ ...r, testName: t.name }));
          }
          setRecentRuns(allRuns.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 15));
        }
      } finally { setLoading(false); }
    })();
  }, [runId, API]);

  if (loading) {
    return (
      <div className="page" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', color: 'var(--text3)' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>◈</div>
          Loading preview...
        </div>
      </div>
    );
  }

  if (!runId) {
    return (
      <div className="page">
        <div className="page-header">
          <div className="page-title">Preview</div>
          <div className="page-sub">Browse test run results and screenshots</div>
        </div>
        <div className="page-body">
          {recentRuns.length === 0 ? (
            <div className="empty-state" style={{ marginTop: 60 }}>
              <div className="empty-icon">◻</div>
              <div className="empty-title">No runs yet</div>
              <div className="empty-sub">Run a test to see the preview here</div>
              <Link to="/runner" className="btn btn-primary" style={{ marginTop: 16 }}>Go to Runner</Link>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 14, fontWeight: 500 }}>Recent test runs — click to preview</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {recentRuns.map(r => (
                  <div key={r.id}
                    onClick={() => navigate(`/preview/${r.id}`)}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 10, cursor: 'pointer', transition: 'all 0.15s' }}
                    onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--accent)'}
                    onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{r.testName || r.test_case_id}</div>
                      <div style={{ fontSize: 11, color: 'var(--text3)', fontFamily: 'var(--font-mono)', marginTop: 3 }}>
                        {new Date(r.created_at).toLocaleString()}
                        {r.duration_ms && ` · ${r.duration_ms}ms`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span className={`badge badge-${r.status}`}>{r.status}</span>
                      <span style={{ fontSize: 13, color: 'var(--accent)' }}>→</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const passed = steps.filter(s => s.status === 'passed').length;
  const failed = steps.filter(s => s.status === 'failed').length;

  return (
    <div className="page">
      {/* Header */}
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', background: 'var(--bg2)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Link to="/preview" style={{ color: 'var(--text3)', fontSize: 13, textDecoration: 'none' }}>← Runs</Link>
            <div style={{ width: 1, height: 16, background: 'var(--border)' }} />
            <div>
              <span style={{ fontWeight: 700, fontSize: 15 }}>{testCase?.name || 'Test Run'}</span>
              <span className={`badge badge-${run?.status}`} style={{ marginLeft: 10 }}>{run?.status}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--green)' }}>✓ {passed}</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--red)' }}>✗ {failed}</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text3)' }}>{run?.duration_ms || 0}ms</span>
            {testCase && <Link to={`/runner/${testCase.id}`} className="btn btn-sm btn-success">⚡ Rerun</Link>}
          </div>
        </div>

        {/* Progress bar */}
        <div className="progress-bar-wrap" style={{ marginTop: 10 }}>
          <div className="progress-bar-fill green" style={{ width: steps.length ? `${(passed / steps.length) * 100}%` : '0%' }} />
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        {/* Step list */}
        <div style={{ width: 300, flexShrink: 0, borderRight: '1px solid var(--border)', overflow: 'auto', background: 'var(--bg2)' }}>
          <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', fontSize: 11, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            {steps.length} Steps
          </div>
          {steps.map(step => (
            <div
              key={step.id}
              onClick={() => setSelectedStep(step)}
              style={{
                padding: '10px 14px',
                cursor: 'pointer',
                borderBottom: '1px solid var(--border)',
                background: selectedStep?.id === step.id ? 'rgba(108,99,255,0.1)' : 'transparent',
                borderLeft: selectedStep?.id === step.id ? '3px solid var(--accent)' : '3px solid transparent',
                transition: 'all 0.1s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 20, height: 20, borderRadius: '50%', background: step.status === 'passed' ? 'var(--green-dim)' : step.status === 'failed' ? 'var(--red-dim)' : 'var(--bg4)', border: `1px solid ${step.status === 'passed' ? 'var(--green)' : step.status === 'failed' ? 'var(--red)' : 'var(--border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: step.status === 'passed' ? 'var(--green)' : step.status === 'failed' ? 'var(--red)' : 'var(--text3)', flexShrink: 0, fontFamily: 'var(--font-mono)' }}>
                  {step.step_number}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--text)' }}>
                    {ACTION_ICONS[step.action] || '⚙️'} {step.action}
                  </div>
                  {step.selector && <div style={{ fontSize: 11, color: 'var(--text3)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{step.selector}</div>}
                </div>
                <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text3)' }}>{step.duration_ms}ms</span>
              </div>
            </div>
          ))}
        </div>

        {/* Step detail & screenshot */}
        <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
          {!selectedStep ? (
            <div className="empty-state" style={{ marginTop: 60 }}>
              <div className="empty-icon">◻</div>
              <div className="empty-title">Select a step</div>
            </div>
          ) : (
            <div>
              {/* Step header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--bg3)', border: '1px solid var(--border2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>
                  {ACTION_ICONS[selectedStep.action] || '⚙️'}
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 18, fontFamily: 'var(--font-mono)' }}>{selectedStep.action}</div>
                  <div style={{ fontSize: 12, color: 'var(--text3)', fontFamily: 'var(--font-mono)' }}>Step {selectedStep.step_number} · {selectedStep.duration_ms}ms</div>
                </div>
                <span className={`badge badge-${selectedStep.status}`} style={{ marginLeft: 'auto' }}>{selectedStep.status}</span>
              </div>

              {/* Details */}
              <div className="grid-2" style={{ marginBottom: 20 }}>
                {selectedStep.selector && (
                  <div className="card">
                    <div className="card-title" style={{ marginBottom: 8 }}>Selector</div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--text)' }}>{selectedStep.selector}</div>
                  </div>
                )}
                {selectedStep.value && (
                  <div className="card">
                    <div className="card-title" style={{ marginBottom: 8 }}>Value</div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--text)' }}>{selectedStep.value}</div>
                  </div>
                )}
              </div>

              {selectedStep.error_message && (
                <div style={{ marginBottom: 20, padding: 14, background: 'var(--red-dim)', border: '1px solid rgba(255,79,107,0.3)', borderRadius: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--red)', marginBottom: 6 }}>Error</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text)' }}>{selectedStep.error_message}</div>
                </div>
              )}

              {/* Screenshot */}
              {selectedStep.screenshot_path ? (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }}>Screenshot</div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: 'var(--bg3)' }}>
                    <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 6 }}>
                      <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#ff5f57' }} />
                      <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#ffbd2e' }} />
                      <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#28ca41' }} />
                    </div>
                    <img
                      src={`http://localhost:3001/screenshots/${selectedStep.screenshot_path.split('/').pop()}`}
                      alt={`Step ${selectedStep.step_number} screenshot`}
                      style={{ width: '100%', display: 'block' }}
                      onError={e => { e.target.parentElement.style.display = 'none'; }}
                    />
                  </div>
                </div>
              ) : (
                <div style={{ padding: '40px 20px', textAlign: 'center', background: 'var(--bg3)', borderRadius: 10, border: '1px dashed var(--border2)', color: 'var(--text3)', fontSize: 13 }}>
                  No screenshot for this step
                </div>
              )}

              {/* All screenshots strip */}
              {steps.filter(s => s.screenshot_path).length > 1 && (
                <div style={{ marginTop: 24 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }}>All Screenshots</div>
                  <div className="screenshot-grid">
                    {steps.filter(s => s.screenshot_path).map(s => (
                      <div key={s.id} className="screenshot-thumb" onClick={() => setSelectedStep(s)}>
                        <img
                          src={`http://localhost:3001/screenshots/${s.screenshot_path.split('/').pop()}`}
                          alt={`Step ${s.step_number}`}
                          onError={e => { e.target.parentElement.style.display = 'none'; }}
                        />
                        <div className="screenshot-label">
                          {ACTION_ICONS[s.action]} Step {s.step_number} · {s.action}
                          <span style={{ float: 'right', color: s.status === 'passed' ? 'var(--green)' : 'var(--red)' }}>
                            {s.status === 'passed' ? '✓' : '✗'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Run history sidebar */}
        {recentRuns.length > 0 && (
          <div style={{ width: 200, flexShrink: 0, borderLeft: '1px solid var(--border)', overflow: 'auto', background: 'var(--bg2)' }}>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', fontSize: 11, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>History</div>
            {recentRuns.map(r => (
              <div
                key={r.id}
                onClick={() => navigate(`/preview/${r.id}`)}
                style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', cursor: 'pointer', background: r.id === runId ? 'rgba(108,99,255,0.1)' : 'transparent' }}
              >
                <span className={`badge badge-${r.status}`} style={{ fontSize: 9 }}>{r.status}</span>
                <div style={{ fontSize: 10, color: 'var(--text3)', fontFamily: 'var(--font-mono)', marginTop: 4 }}>{new Date(r.created_at).toLocaleString()}</div>
                {r.duration_ms && <div style={{ fontSize: 10, color: 'var(--text3)', fontFamily: 'var(--font-mono)' }}>{r.duration_ms}ms</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
