import React, { useContext, useState, useEffect, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { AppContext } from '../App';
import axios from 'axios';

const SAMPLE_SCRIPT = `// Navigate to page
await page.goto('https://example.com');

// Wait for content
await page.waitForSelector('h1');

// Assert title
await expect(page).toHaveTitle('Example Domain');

// Take screenshot
await page.screenshot();
`;

const ACTION_COLORS = {
  navigate: '#3da8ff',
  click: '#ffc553',
  fill: '#3dd68c',
  type: '#3dd68c',
  waitForSelector: '#9b8aff',
  assertTitle: '#ff8a3d',
  screenshot: '#ff4f6b',
  wait: '#9a9db0',
  selectOption: '#3dd68c',
  check: '#3dd68c',
  custom: '#5c5f72',
};

function StepsPreview({ steps }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {steps.map((step, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            padding: '8px 12px',
            background: 'var(--bg)',
            borderRadius: 6,
            border: '1px solid var(--border)',
          }}
        >
          <div
            style={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              background: 'var(--bg4)',
              border: '1px solid var(--border2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 10,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text3)',
              flexShrink: 0,
            }}
          >
            {i + 1}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                fontFamily: 'var(--font-mono)',
                color: ACTION_COLORS[step.action] || '#9a9db0',
              }}
            >
              {step.action}
            </span>

            {step.selector && (
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--text3)',
                  fontFamily: 'var(--font-mono)',
                  marginLeft: 8,
                }}
              >
                selector:{' '}
                <span style={{ color: 'var(--text2)' }}>{step.selector}</span>
              </span>
            )}

            {step.value && (
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--text3)',
                  fontFamily: 'var(--font-mono)',
                  marginLeft: 8,
                }}
              >
                value:{' '}
                <span style={{ color: 'var(--text2)' }}>"{step.value}"</span>
              </span>
            )}
          </div>
        </div>
      ))}

      {steps.length === 0 && (
        <div
          style={{
            textAlign: 'center',
            padding: '30px 0',
            color: 'var(--text3)',
            fontSize: 12,
          }}
        >
          Start typing to see step preview
        </div>
      )}
    </div>
  );
}

export default function TestEditor() {
  const { testId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { API, suites } = useContext(AppContext);

  const [form, setForm] = useState({
    name: '',
    description: '',
    script: SAMPLE_SCRIPT,
    tags: '',
    suite_id: searchParams.get('suite') || '',
  });

  const [steps, setSteps] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [activeTab, setActiveTab] = useState('script');
  const [lineCount, setLineCount] = useState(0);

  const textareaRef = React.useRef(null);

  // ✅ FIX 1: unified loader (recorded script + API)
  useEffect(() => {
    const recorded = localStorage.getItem('recordedScript');
    if (recorded) localStorage.removeItem('recordedScript');

    let initialScript = recorded;

    if (testId) {
      axios.get(`${API}/api/tests/${testId}`).then((r) => {
        setForm({
          name: r.data.name,
          description: r.data.description || '',
          script: initialScript || r.data.script || '',
          tags: r.data.tags || '',
          suite_id: r.data.suite_id || '',
        });
      });
    } else {
      setForm((prev) => ({
        ...prev,
        script: initialScript || prev.script,
      }));
    }
  }, [testId, API]);

  // ✅ FIX 2: step parser (always sync with script)
  const parseSteps = useCallback(
    async (script) => {
      try {
        const r = await axios.post(`${API}/api/parse-steps`, { script });
        setSteps(r.data || []);
      } catch (e) {
        setSteps([]);
      }
    },
    [API]
  );

  useEffect(() => {
    if (!form.script) return;

    const timeout = setTimeout(() => {
      parseSteps(form.script);
      setLineCount(form.script.split('\n').length);
    }, 200);

    return () => clearTimeout(timeout);
  }, [form.script, parseSteps]);

  const save = async () => {
    if (!form.name.trim() || !form.script.trim()) return;
    setSaving(true);

    try {
      if (testId) {
        await axios.put(`${API}/api/tests/${testId}`, form);
      } else {
        const r = await axios.post(`${API}/api/tests`, form);
        navigate(`/editor/${r.data.id}`);
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <div className="toolbar">
        <div style={{ flex: 1, display: 'flex', gap: 12 }}>
          <input
            style={{ width: 280 }}
            value={form.name}
            onChange={(e) =>
              setForm((p) => ({ ...p, name: e.target.value }))
            }
            placeholder="Test name..."
          />

          <select
            style={{ width: 160 }}
            value={form.suite_id}
            onChange={(e) =>
              setForm((p) => ({ ...p, suite_id: e.target.value }))
            }
          >
            <option value="">No suite</option>
            {suites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            style={{ width: 180 }}
            value={form.tags}
            onChange={(e) =>
              setForm((p) => ({ ...p, tags: e.target.value }))
            }
            placeholder="Tags..."
          />
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <span style={{ fontSize: 11 }}>
            {lineCount} lines · {steps.length} steps
          </span>

          <button
            className="btn btn-secondary"
            onClick={() =>
              setActiveTab(activeTab === 'script' ? 'steps' : 'script')
            }
          >
            Toggle
          </button>

          <button
            className="btn btn-primary"
            onClick={save}
            disabled={saving || !form.name.trim()}
          >
            {saved ? 'Saved' : saving ? 'Saving...' : 'Save'}
          </button>

          {testId && (
            <button
              className="btn btn-success"
              onClick={() => navigate(`/runner/${testId}`)}
            >
              Run
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', height: '100%' }}>
        {/* Editor */}
        <textarea
          value={form.script}
          onChange={(e) =>
            setForm((p) => ({ ...p, script: e.target.value }))
          }
          style={{ flex: 1, fontFamily: 'monospace' }}
        />

        {/* Steps */}
        <div style={{ width: 360, padding: 16 }}>
          <StepsPreview steps={steps} />
        </div>
      </div>
    </div>
  );
}