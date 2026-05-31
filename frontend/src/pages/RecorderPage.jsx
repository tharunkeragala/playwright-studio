import React, { useState, useContext, useEffect, useRef } from 'react';
import axios from 'axios';
import { AppContext } from '../App';

/**
 * Format a structured selector → one-line display string.
 * Priority: id → xpath → name → testid → tag
 */
function formatSelector(action) {
  if (!action) return '';
  if (action.selectorDisplay) return action.selectorDisplay;

  const s = action.selector;
  if (!s)                    return action.url || '';
  if (typeof s === 'string') return s;

  if (s.id)     return `#${s.id}`;
  if (s.xpath)  return s.xpath;
  if (s.name)   return `[name="${s.name}"]`;
  if (s.testid) return `[data-testid="${s.testid}"]`;
  if (s.tag)    return `<${s.tag}>`;

  return JSON.stringify(s);
}

/** Colour-coded pills for every attribute captured on the element. */
function SelectorBadges({ selector }) {
  if (!selector || typeof selector === 'string') return null;

  const defs = [
    { key: 'id',     color: '#4caf50', bg: '#1a3a1a' },
    { key: 'xpath',  color: '#64b5f6', bg: '#1a2a4a' },
    { key: 'name',   color: '#ffb74d', bg: '#2a1a00' },
    { key: 'testid', color: '#ce93d8', bg: '#1a001a' },
    { key: 'tag',    color: '#aaa',    bg: '#222'    },
  ].filter((d) => selector[d.key]);

  if (!defs.length) return null;

  return (
    <span style={{ marginLeft: 6 }}>
      {defs.map(({ key, color, bg }) => (
        <span
          key={key}
          title={`${key}: ${selector[key]}`}
          style={{
            display:       'inline-block',
            marginRight:   3,
            padding:       '1px 5px',
            borderRadius:  3,
            fontSize:      10,
            background:    bg,
            color,
            border:        '1px solid #333',
            maxWidth:      160,
            overflow:      'hidden',
            textOverflow:  'ellipsis',
            whiteSpace:    'nowrap',
            verticalAlign: 'middle',
          }}
        >
          {key}
        </span>
      ))}
    </span>
  );
}

export default function RecorderPage() {
  const { API } = useContext(AppContext);

  const [url,       setUrl]       = useState('');
  const [sessionId, setSessionId] = useState(null);
  const [recording, setRecording] = useState(false);
  const [actions,   setActions]   = useState([]);

  // Stable refs so the WS onmessage closure never goes stale
  const sessionIdRef = useRef(null);
  const wsRef        = useRef(null);

  // ── Derive WS URL from the API base URL ──────────────────────────────────
  // API is typically "http://localhost:3001" or "https://myhost/api"
  // We strip any trailing /api path and flip the protocol to ws/wss.
  function getWsUrl(apiBase) {
    if (!apiBase) return 'ws://localhost:3001';
    return apiBase
      .replace(/\/api\/?$/, '')   // remove trailing /api
      .replace(/^https/, 'wss')
      .replace(/^http/,  'ws');
  }

  // ── Open a DEDICATED WebSocket when recording starts ─────────────────────
  // We intentionally open our own socket (not the shared AppContext one)
  // so we can filter strictly by sessionId and guarantee we never miss a
  // message that AppContext might have already consumed or deduplicated.
  useEffect(() => {
    if (!recording || !sessionId) return;

    sessionIdRef.current = sessionId;

    const wsUrl = getWsUrl(API);
    const ws    = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen  = () => console.log('[RecorderWS] connected to', wsUrl);
    ws.onerror = (e) => console.error('[RecorderWS] error', e);
    ws.onclose = ()  => console.log('[RecorderWS] closed');

    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch (_) { return; }

      if (
        msg.type      === 'record_action' &&
        msg.sessionId === sessionIdRef.current
      ) {
        const incoming = msg.action;

        setActions((prev) => {
          // Deduplicate consecutive fill events on the same selector
          if (
            incoming.action === 'fill' &&
            prev.length > 0 &&
            prev[prev.length - 1].action === 'fill' &&
            JSON.stringify(prev[prev.length - 1].selector) ===
              JSON.stringify(incoming.selector)
          ) {
            const copy = [...prev];
            copy[copy.length - 1] = incoming;
            return copy;
          }
          return [...prev, incoming];
        });
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [recording, sessionId, API]);

  // ── Start ────────────────────────────────────────────────────────────────
  const start = async () => {
    if (!url.trim()) return;
    try {
      const res = await axios.post(`${API}/api/recorder/start`, { url });
      setActions([]);
      setSessionId(res.data.sessionId);
      setRecording(true);
    } catch (err) {
      console.error('Failed to start recording:', err);
    }
  };

  // ── Stop ─────────────────────────────────────────────────────────────────
  const stop = async () => {
    if (!sessionId) return;
    try {
      const res = await axios.post(`${API}/api/recorder/stop/${sessionId}`);

      setRecording(false);
      setSessionId(null);
      sessionIdRef.current = null;

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      localStorage.setItem('recordedScript',  res.data.script);
      localStorage.setItem('recordedActions', JSON.stringify(res.data.actions));
      window.location.href = '/editor';
    } catch (err) {
      console.error('Failed to stop recording:', err);
      setRecording(false);
    }
  };

  // ── Action colour map ────────────────────────────────────────────────────
  const actionStyle = (type) => ({
    padding:      '2px 8px',
    borderRadius: 3,
    fontWeight:   700,
    fontSize:     11,
    minWidth:     54,
    textAlign:    'center',
    background:
      type === 'click'    ? '#2a1500' :
      type === 'fill'     ? '#001a2a' :
      type === 'select'   ? '#1a001a' :
      type === 'navigate' ? '#001a00' : '#1a1a1a',
    color:
      type === 'click'    ? '#ff9800' :
      type === 'fill'     ? '#29b6f6' :
      type === 'select'   ? '#ce93d8' :
      type === 'navigate' ? '#4caf50' : '#aaa',
  });

  return (
    <div className="page">
      {/* ── URL + controls ──────────────────────────────────────────────── */}
      <div className="card" style={{ padding: 20 }}>
        <h2>🎥 Test Recorder</h2>

        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com"
          disabled={recording}
          style={{ width: '100%' }}
        />

        <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
          {!recording ? (
            <button
              className="btn btn-primary"
              onClick={start}
              disabled={!url.trim()}
            >
              ▶ Start Recording
            </button>
          ) : (
            <button className="btn btn-danger" onClick={stop}>
              ⏹ Stop &amp; Save
            </button>
          )}

          {recording && (
            <span style={{ color: '#f55', fontSize: 13 }}>
              ● Recording — interact with the browser window that opened
            </span>
          )}
        </div>
      </div>

      {/* ── Live actions ────────────────────────────────────────────────── */}
      <div className="card" style={{ marginTop: 20, padding: 20 }}>
        <h3 style={{ margin: '0 0 12px' }}>
          Live Actions
          <span style={{ marginLeft: 8, fontSize: 13, color: '#666', fontWeight: 400 }}>
            ({actions.length})
          </span>
        </h3>

        {actions.length === 0 && (
          <div style={{ color: '#555', fontSize: 13 }}>
            {recording ? 'Waiting for interactions…' : 'No actions recorded yet.'}
          </div>
        )}

        {actions.map((a, i) => (
          <div
            key={i}
            style={{
              display:      'flex',
              alignItems:   'center',
              padding:      '6px 0',
              borderBottom: '1px solid #1e1e1e',
              fontSize:     13,
              gap:          8,
            }}
          >
            {/* Index */}
            <span style={{ color: '#444', minWidth: 22, textAlign: 'right', flexShrink: 0 }}>
              {i + 1}.
            </span>

            {/* Action badge */}
            <span style={actionStyle(a.action)}>{a.action}</span>

            {/* Primary selector / URL */}
            <span
              style={{
                color:        '#ccc',
                flex:         1,
                overflow:     'hidden',
                textOverflow: 'ellipsis',
                whiteSpace:   'nowrap',
                fontSize:     12,
              }}
            >
              {formatSelector(a)}
            </span>

            {/* Attribute pills */}
            {a.action !== 'navigate' && (
              <SelectorBadges selector={a.selector} />
            )}

            {/* Value */}
            {a.value !== undefined && a.value !== null && (
              <span style={{ color: '#81c784', fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0 }}>
                → &quot;{a.value}&quot;
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}