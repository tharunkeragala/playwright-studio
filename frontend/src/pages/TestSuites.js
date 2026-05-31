import React, { useContext, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AppContext } from '../App';
import axios from 'axios';

export default function TestSuites() {
  const { API, suites, fetchSuites } = useContext(AppContext);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: '', description: '' });
  const [tests, setTests] = useState({});
  const [expandedSuite, setExpandedSuite] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadTests = async (suiteId) => {
    const r = await axios.get(`${API}/api/suites/${suiteId}/tests`);
    setTests(prev => ({ ...prev, [suiteId]: r.data }));
  };

  const createSuite = async () => {
    if (!form.name.trim()) return;
    setLoading(true);
    try {
      await axios.post(`${API}/api/suites`, form);
      fetchSuites();
      setShowModal(false);
      setForm({ name: '', description: '' });
    } finally { setLoading(false); }
  };

  const deleteSuite = async (id) => {
    if (!window.confirm('Delete this suite and all its tests?')) return;
    await axios.delete(`${API}/api/suites/${id}`);
    fetchSuites();
  };

  const toggleSuite = async (id) => {
    if (expandedSuite === id) {
      setExpandedSuite(null);
    } else {
      setExpandedSuite(id);
      if (!tests[id]) await loadTests(id);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="page-title">Test Suites</div>
            <div className="page-sub">Organize your tests into logical groups</div>
          </div>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>+ New Suite</button>
        </div>
      </div>

      <div className="page-body">
        {suites.length === 0 ? (
          <div className="empty-state" style={{ marginTop: 60 }}>
            <div className="empty-icon">⊞</div>
            <div className="empty-title">No test suites yet</div>
            <div className="empty-sub">Create a suite to group your tests</div>
            <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setShowModal(true)}>Create Suite</button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {suites.map(suite => (
              <div key={suite.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', cursor: 'pointer' }}
                  onClick={() => toggleSuite(suite.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <span style={{ color: expandedSuite === suite.id ? 'var(--accent)' : 'var(--text3)', fontSize: 13, transition: 'transform 0.2s', display: 'inline-block', transform: expandedSuite === suite.id ? 'rotate(90deg)' : 'none' }}>▶</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{suite.name}</div>
                      {suite.description && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{suite.description}</div>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <span style={{ fontSize: 12, color: 'var(--text3)', fontFamily: 'var(--font-mono)' }}>{suite.test_count} tests</span>
                    <Link to={`/editor?suite=${suite.id}`} className="btn btn-sm btn-secondary" onClick={e => e.stopPropagation()}>+ Add Test</Link>
                    <button className="btn btn-sm btn-danger" onClick={e => { e.stopPropagation(); deleteSuite(suite.id); }}>Delete</button>
                  </div>
                </div>

                {expandedSuite === suite.id && (
                  <div style={{ borderTop: '1px solid var(--border)', background: 'var(--bg)' }}>
                    {!tests[suite.id] ? (
                      <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>Loading...</div>
                    ) : tests[suite.id].length === 0 ? (
                      <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>No tests in this suite</div>
                    ) : (
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Tags</th>
                            <th>Status</th>
                            <th>Updated</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tests[suite.id].map(test => (
                            <tr key={test.id}>
                              <td>
                                <div style={{ fontWeight: 600, color: 'var(--text)' }}>{test.name}</div>
                                {test.description && <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{test.description}</div>}
                              </td>
                              <td>
                                {test.tags && test.tags.split(',').filter(Boolean).map(tag => (
                                  <span key={tag} className="tag" style={{ marginRight: 4 }}>{tag.trim()}</span>
                                ))}
                              </td>
                              <td><span className={`badge badge-${test.status || 'idle'}`}>{test.status || 'idle'}</span></td>
                              <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{new Date(test.updated_at).toLocaleDateString()}</td>
                              <td>
                                <div style={{ display: 'flex', gap: 6 }}>
                                  <Link to={`/editor/${test.id}`} className="btn btn-sm btn-secondary">Edit</Link>
                                  <Link to={`/runner/${test.id}`} className="btn btn-sm btn-success">Run</Link>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-title">New Test Suite</div>
            <div className="form-group">
              <label className="form-label">Suite Name *</label>
              <input
                autoFocus
                value={form.name}
                onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Login Flow Tests"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea
                value={form.description}
                onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
                placeholder="What does this suite cover?"
                rows={3}
              />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={createSuite} disabled={loading || !form.name.trim()}>
                {loading ? 'Creating...' : 'Create Suite'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
