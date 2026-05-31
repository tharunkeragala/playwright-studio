import React, { useState, useEffect, useCallback, useRef } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import axios from 'axios';
import Dashboard from './pages/Dashboard';
import TestSuites from './pages/TestSuites';
import TestEditor from './pages/TestEditor';
import TestRunner from './pages/TestRunner';
import PreviewPanel from './pages/PreviewPanel';
import RecorderPage from './pages/RecorderPage';
import './App.css';

const API = 'http://localhost:3001';

export const AppContext = React.createContext(null);

function NavItem({ to, icon, label }) {
  const location = useLocation();
  const active = location.pathname === to || (to !== '/' && location.pathname.startsWith(to));
  return (
    <Link to={to} className={`nav-item ${active ? 'active' : ''}`}>
      <span className="nav-icon">{icon}</span>
      <span className="nav-label">{label}</span>
    </Link>
  );
}

function App() {
  const [suites, setSuites] = useState([]);
  const [stats, setStats] = useState({});
  const [wsMessages, setWsMessages] = useState([]);
  const [activeRun, setActiveRun] = useState(null);
  const wsRef = useRef(null);

  const fetchSuites = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/api/suites`);
      setSuites(r.data);
    } catch (e) {}
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/api/stats`);
      setStats(r.data);
    } catch (e) {}
  }, []);

  useEffect(() => {
    fetchSuites();
    fetchStats();

    const ws = new WebSocket('ws://localhost:3001');
    wsRef.current = ws;
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      setWsMessages(prev => [...prev.slice(-200), msg]);
      if (msg.type === 'run_started') setActiveRun(msg.runId);
      if (msg.type === 'run_completed') {
        setActiveRun(null);
        fetchStats();
      }
    };
    return () => ws.close();
  }, [fetchSuites, fetchStats]);

  const ctx = { API, suites, stats, wsMessages, activeRun, fetchSuites, fetchStats };

  return (
    <AppContext.Provider value={ctx}>
      <BrowserRouter>
        <div className="app-shell">
          <aside className="sidebar">
            <div className="sidebar-brand">
              <div className="brand-icon">▶</div>
              <div className="brand-text">
                <span className="brand-name">Playwright</span>
                <span className="brand-sub">Studio</span>
              </div>
            </div>
            <nav className="sidebar-nav">
              <NavItem to="/" icon="◈" label="Dashboard" />
              <NavItem to="/suites" icon="⊞" label="Test Suites" />
              <NavItem to="/editor" icon="✦" label="Editor" />
              <NavItem to="/runner" icon="⚡" label="Runner" />
              <NavItem to="/preview" icon="◻" label="Preview" />
              <NavItem to="/recorder" icon="🎥" label="Recorder" />
            </nav>
            <div className="sidebar-footer">
              {activeRun && (
                <div className="running-badge">
                  <span className="pulse-dot"></span>
                  Running...
                </div>
              )}
              <div className="footer-stats">
                <div className="fs-item">
                  <span className="fs-val">{stats.total_tests || 0}</span>
                  <span className="fs-lbl">Tests</span>
                </div>
                <div className="fs-item">
                  <span className="fs-val passed">
                    {stats.passed_runs || 0}
                  </span>
                  <span className="fs-lbl">Passed</span>
                </div>
                <div className="fs-item">
                  <span className="fs-val failed">
                    {stats.failed_runs || 0}
                  </span>
                  <span className="fs-lbl">Failed</span>
                </div>
              </div>
            </div>
          </aside>

          <main className="main-content">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/suites" element={<TestSuites />} />
              <Route path="/editor" element={<TestEditor />} />
              <Route path="/editor/:testId" element={<TestEditor />} />
              <Route path="/runner" element={<TestRunner />} />
              <Route path="/runner/:testId" element={<TestRunner />} />
              <Route path="/preview/:runId" element={<PreviewPanel />} />
              <Route path="/preview" element={<PreviewPanel />} />
              <Route path="/recorder" element={<RecorderPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </AppContext.Provider>
  );
}

export default App;
