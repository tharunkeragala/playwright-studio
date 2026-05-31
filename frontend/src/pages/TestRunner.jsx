import React, { useContext, useState, useEffect, useRef } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { AppContext } from "../App";
import axios from "axios";

// ── Selector helpers ──────────────────────────────────────────────────────────

function parseSelector(raw) {
  if (!raw || typeof raw !== "string") return raw;
  try {
    const p = JSON.parse(raw);
    if (p && typeof p === "object") return p;
  } catch (_) {}
  return raw;
}

function formatSelector(sel) {
  if (!sel)                    return "";
  if (typeof sel === "string") return sel;
  if (sel.id)     return `#${sel.id}`;
  if (sel.xpath)  return sel.xpath;
  if (sel.name)   return `[name="${sel.name}"]`;
  if (sel.testid) return `[data-testid="${sel.testid}"]`;
  if (sel.css)    return sel.css;
  if (sel.tag)    return `<${sel.tag}>`;
  return JSON.stringify(sel);
}

function SelectorBadges({ selector }) {
  const s = parseSelector(selector);
  if (!s || typeof s === "string") return null;

  const defs = [
    { key: "id",     color: "#4caf50", bg: "#1a3a1a" },
    { key: "xpath",  color: "#64b5f6", bg: "#1a2a4a" },
    { key: "name",   color: "#ffb74d", bg: "#2a1a00" },
    { key: "testid", color: "#ce93d8", bg: "#1a001a" },
    { key: "tag",    color: "#aaa",    bg: "#222"    },
  ].filter((d) => s[d.key]);

  if (!defs.length) return null;

  return (
    <div style={{ display: "flex", gap: 3, flexWrap: "wrap", marginTop: 2 }}>
      {defs.map(({ key, color, bg }) => (
        <span
          key={key}
          title={`${key}: ${s[key]}`}
          style={{
            fontSize:     10,
            padding:      "1px 5px",
            borderRadius: 3,
            background:   bg,
            color,
            border:       "1px solid #333",
            maxWidth:     160,
            overflow:     "hidden",
            textOverflow: "ellipsis",
            whiteSpace:   "nowrap",
          }}
        >
          {key}
        </span>
      ))}
    </div>
  );
}

// ── Step row ──────────────────────────────────────────────────────────────────

function StepRow({ step, isLive }) {
  const sel = parseSelector(step.selector);

  const statusColor =
    step.status === "passed"  ? "#4caf50" :
    step.status === "failed"  ? "#f44336" :
    step.status === "aborted" ? "#ff9800" :
    step.status === "running" ? "#29b6f6" :
    "#666";

  return (
    <div
      style={{
        display:      "flex",
        alignItems:   "flex-start",
        padding:      "8px 10px",
        borderBottom: "1px solid #1a1a1a",
        gap:          10,
        opacity:      isLive ? 1 : 0.88,
      }}
    >
      {/* Step number */}
      <div style={{ minWidth: 24, color: "#444", fontSize: 12, paddingTop: 2, textAlign: "right", flexShrink: 0 }}>
        {step.step_number || step.stepNum}
      </div>

      {/* Info block */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 13, color: "#ddd" }}>{step.action}</div>

        {sel && (
          <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>
            {formatSelector(sel)}
            <SelectorBadges selector={sel} />
          </div>
        )}

        {step.value && (
          <div style={{ fontSize: 12, color: "#81c784", marginTop: 2 }}>
            value: &quot;{step.value}&quot;
          </div>
        )}

        {!sel && !step.value && step.raw && (
          <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{step.raw}</div>
        )}

        {(step.error || step.error_message) && (
          <div style={{ fontSize: 12, color: "#f44336", marginTop: 3 }}>
            ✗ {step.error || step.error_message}
          </div>
        )}

        {step.screenshotPath && (
          <a
            href={step.screenshotPath}
            target="_blank"
            rel="noreferrer"
            style={{ fontSize: 11, color: "#64b5f6", marginTop: 4, display: "inline-block" }}
          >
            📷 screenshot
          </a>
        )}
      </div>

      {/* Status + duration */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, flexShrink: 0 }}>
        <span
          style={{
            fontSize:     11,
            fontWeight:   700,
            color:        statusColor,
            padding:      "2px 7px",
            borderRadius: 3,
            background:   `${statusColor}18`,
            border:       `1px solid ${statusColor}44`,
            whiteSpace:   "nowrap",
          }}
        >
          {step.status === "running" ? "⟳ running" : step.status}
        </span>

        {step.duration_ms && (
          <span style={{ fontSize: 11, color: "#444" }}>{step.duration_ms}ms</span>
        )}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function TestRunner() {
  const { testId }          = useParams();
  const navigate            = useNavigate();
  const { API, wsMessages } = useContext(AppContext);

  const [tests,        setTests]        = useState([]);
  const [selectedTest, setSelectedTest] = useState(null);
  const [currentRun,   setCurrentRun]   = useState(null);
  const [liveSteps,    setLiveSteps]    = useState([]);
  const [runHistory,   setRunHistory]   = useState([]);
  const [running,      setRunning]      = useState(false);
  const [liveFrame,    setLiveFrame]    = useState(null);
  const [filter,       setFilter]       = useState("");
  const [stopping,     setStopping]     = useState(false);

  const frameBuffer    = useRef([]);
  const stepsEndRef    = useRef(null);
  const currentRunId   = useRef(null); // stable ref for WS handler

  // ── Load tests ────────────────────────────────────────────────────────────
  useEffect(() => {
    axios.get(`${API}/api/tests`).then((r) => {
      setTests(r.data);
      if (testId) {
        const t = r.data.find((x) => x.id === testId);
        if (t) setSelectedTest(t);
      }
    });
  }, [API, testId]);

  // ── Run history ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedTest) return;
    axios
      .get(`${API}/api/tests/${selectedTest.id}/runs`)
      .then((r) => setRunHistory(r.data));
  }, [API, selectedTest]);

  // ── Refresh history helper ────────────────────────────────────────────────
  const refreshHistory = () => {
    if (!selectedTest) return;
    axios
      .get(`${API}/api/tests/${selectedTest.id}/runs`)
      .then((r) => setRunHistory(r.data));
  };

  // ── WebSocket messages ────────────────────────────────────────────────────
  useEffect(() => {
    const latest = wsMessages[wsMessages.length - 1];
    if (!latest) return;

    switch (latest.type) {

      // ── Live frame ──────────────────────────────────────────────────────
      case "live_frame": {
        if (latest.runId !== currentRunId.current) break;
        frameBuffer.current.push(latest.frame);
        if (frameBuffer.current.length >= 1) {
          const frame = frameBuffer.current.pop();
          requestAnimationFrame(() =>
            setLiveFrame(`data:image/jpeg;base64,${frame}`)
          );
        }
        break;
      }

      // ── Run started ─────────────────────────────────────────────────────
      case "run_started":
        currentRunId.current = latest.runId;
        setLiveFrame(null);
        setLiveSteps([]);
        frameBuffer.current = [];
        setStopping(false);
        setRunning(true);
        setCurrentRun({ id: latest.runId, status: "running", testCaseId: latest.testCaseId });
        break;

      // ── Step started ────────────────────────────────────────────────────
      case "step_started": {
        if (latest.runId !== currentRunId.current) break;

        const step = {
          stepNum:  latest.stepNum,
          action:   latest.step?.action,
          selector: latest.step?.selector,
          value:    latest.step?.value,
          raw:      latest.step?.raw,
          status:   "running",
          total:    latest.total,
        };

        setLiveSteps((prev) => {
          const idx = prev.findIndex((s) => s.stepNum === step.stepNum);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = step;
            return copy;
          }
          return [...prev, step];
        });
        break;
      }

      // ── Step completed / failed ─────────────────────────────────────────
      case "step_completed":
      case "step_failed": {
        if (latest.runId !== currentRunId.current) break;

        setLiveSteps((prev) =>
          prev.map((s) =>
            s.stepNum === latest.stepNum
              ? {
                  ...s,
                  status:         latest.status || "failed",
                  duration_ms:    latest.duration,
                  error:          latest.error,
                  screenshotPath: latest.screenshotPath,
                }
              : s
          )
        );
        break;
      }

      // ── Run aborted (mid-run cancel signal acknowledged) ────────────────
      case "run_aborted": {
        if (latest.runId !== currentRunId.current) break;
        // Mark any still-running steps as aborted
        setLiveSteps((prev) =>
          prev.map((s) =>
            s.status === "running" ? { ...s, status: "aborted" } : s
          )
        );
        break;
      }

      // ── Run completed (passed / failed / aborted) ───────────────────────
      case "run_completed": {
        setCurrentRun((prev) =>
          prev ? { ...prev, status: latest.status, duration: latest.duration, error: latest.error }
               : null
        );
        setRunning(false);
        setStopping(false);
        refreshHistory();
        break;
      }

      default:
        break;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsMessages]);

  // ── Auto-scroll steps ─────────────────────────────────────────────────────
  useEffect(() => {
    stepsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [liveSteps]);

  // ── Run ───────────────────────────────────────────────────────────────────
  const runTest = async () => {
    if (!selectedTest || running) return;
    setRunning(true);
    setStopping(false);
    setLiveSteps([]);
    setLiveFrame(null);
    frameBuffer.current  = [];
    currentRunId.current = null;
    setCurrentRun(null);

    try {
      await axios.post(`${API}/api/tests/${selectedTest.id}/run`);
    } catch (err) {
      setRunning(false);
    }
  };

  // ── Stop ──────────────────────────────────────────────────────────────────
  // Calls POST /api/runs/:runId/cancel → server calls cancelRun(runId)
  const stopTest = async () => {
    if (!currentRun?.id || !running || stopping) return;
    setStopping(true);
    try {
      await axios.post(`${API}/api/runs/${currentRun.id}/cancel`);
    } catch (err) {
      console.error("Failed to cancel run:", err);
      setStopping(false);
    }
    // UI clears when run_completed { status: 'aborted' } arrives via WS
  };

  // ── Derived ───────────────────────────────────────────────────────────────
  const passedCount  = liveSteps.filter((s) => s.status === "passed").length;
  const failedCount  = liveSteps.filter((s) => s.status === "failed").length;
  const runningCount = liveSteps.filter((s) => s.status === "running").length;

  const filteredTests = tests.filter(
    (t) =>
      t.name.toLowerCase().includes(filter.toLowerCase()) ||
      (t.suite_name || "").toLowerCase().includes(filter.toLowerCase())
  );

  const statusColor = (s) =>
    s === "passed"  ? "#4caf50" :
    s === "failed"  ? "#f44336" :
    s === "aborted" ? "#ff9800" : "#aaa";

  return (
    <div className="page">
      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <div className="toolbar">
        <span style={{ fontWeight: 700, flex: 1 }}>Test Runner</span>

        {/* Run — shown when idle */}
        {selectedTest && !running && (
          <button className="btn btn-primary" onClick={runTest}>
            ⚡ Run Test
          </button>
        )}

        {/* Stop — shown while running */}
        {running && (
          <button
            className="btn btn-danger"
            onClick={stopTest}
            disabled={stopping}
            style={{ minWidth: 100 }}
          >
            {stopping ? "Stopping…" : "⏹ Stop"}
          </button>
        )}

        {/* View report — after run finishes */}
        {currentRun && currentRun.status !== "running" && (
          <Link to={`/preview/${currentRun.id}`} className="btn btn-secondary">
            View Report
          </Link>
        )}
      </div>

      <div
        style={{
          flex:                1,
          display:             "grid",
          gridTemplateColumns: "280px 1fr 260px",
          height:              "100%",
          overflow:            "hidden",
        }}
      >
        {/* ── LEFT: test list ─────────────────────────────────────────── */}
        <div style={{ borderRight: "1px solid #2a2a2a", overflow: "auto" }}>
          <input
            placeholder="Filter tests…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ width: "100%", boxSizing: "border-box" }}
          />

          {filteredTests.map((test) => (
            <div
              key={test.id}
              onClick={() => {
                if (running) return; // don't switch mid-run
                setSelectedTest(test);
                navigate(`/runner/${test.id}`);
              }}
              style={{
                padding:    "10px 12px",
                cursor:     running ? "not-allowed" : "pointer",
                background: selectedTest?.id === test.id ? "#1e1e1e" : "transparent",
                borderLeft: selectedTest?.id === test.id
                  ? "3px solid #4caf50"
                  : "3px solid transparent",
                opacity: running && selectedTest?.id !== test.id ? 0.4 : 1,
              }}
            >
              <div style={{ fontWeight: 500, fontSize: 13 }}>{test.name}</div>
              {test.suite_name && (
                <div style={{ fontSize: 11, color: "#555" }}>{test.suite_name}</div>
              )}
            </div>
          ))}
        </div>

        {/* ── CENTER: browser + steps ─────────────────────────────────── */}
        <div style={{ padding: 12, overflow: "auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Live Browser</h3>
            {running && <span style={{ fontSize: 12, color: "#f55" }}>● LIVE</span>}
            {stopping && <span style={{ fontSize: 12, color: "#ff9800" }}>⏹ Stopping…</span>}
            {currentRun?.status === "aborted" && !running && (
              <span style={{ fontSize: 12, color: "#ff9800" }}>⏹ STOPPED</span>
            )}
          </div>

          {/* Viewport */}
          <div style={{ border: "1px solid #2a2a2a", height: 400, background: "#0d0d0d" }}>
            {liveFrame ? (
              <img
                src={liveFrame}
                alt="live browser"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            ) : (
              <div
                style={{
                  height: 400, display: "flex", alignItems: "center",
                  justifyContent: "center", color: "#333", fontSize: 13,
                }}
              >
                {running ? "Waiting for stream…" : "No active run"}
              </div>
            )}
          </div>

          {/* Summary bar */}
          {liveSteps.length > 0 && (
            <div style={{ display: "flex", gap: 14, marginTop: 10, fontSize: 12 }}>
              <span style={{ color: "#4caf50" }}>✓ {passedCount} passed</span>
              <span style={{ color: "#f44336" }}>✗ {failedCount} failed</span>
              {runningCount > 0 && (
                <span style={{ color: "#29b6f6" }}>⟳ {runningCount} running</span>
              )}
              <span style={{ color: "#444" }}>of {liveSteps.length} steps</span>
            </div>
          )}

          {/* Aborted banner */}
          {currentRun?.status === "aborted" && !running && (
            <div
              style={{
                marginTop:    10,
                padding:      "8px 12px",
                background:   "#2a1800",
                border:       "1px solid #ff980055",
                borderRadius: 4,
                color:        "#ff9800",
                fontSize:     13,
              }}
            >
              ⏹ Run was stopped manually. {passedCount} step{passedCount !== 1 ? "s" : ""} completed.
            </div>
          )}

          <h3 style={{ marginTop: 16, marginBottom: 6 }}>Steps</h3>

          {liveSteps.map((step, i) => (
            <StepRow key={i} step={step} isLive={running} />
          ))}

          <div ref={stepsEndRef} />
        </div>

        {/* ── RIGHT: run history ──────────────────────────────────────── */}
        <div style={{ borderLeft: "1px solid #2a2a2a", padding: 12, overflow: "auto" }}>
          <h4 style={{ margin: "0 0 10px" }}>Run History</h4>

          {runHistory.length === 0 && (
            <div style={{ color: "#444", fontSize: 12 }}>No runs yet.</div>
          )}

          {runHistory.map((r) => (
            <div
              key={r.id}
              style={{ padding: "8px 0", borderBottom: "1px solid #1a1a1a", fontSize: 12 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: statusColor(r.status), fontWeight: 600 }}>
                  {r.status === "passed"  ? "✓" :
                   r.status === "aborted" ? "⏹" : "✗"}{" "}
                  {r.status}
                </span>

                <Link
                  to={`/preview/${r.id}`}
                  style={{ fontSize: 11, color: "#64b5f6" }}
                >
                  view →
                </Link>
              </div>

              <div style={{ color: "#555", marginTop: 2 }}>
                {r.duration_ms != null ? `${r.duration_ms}ms` : "—"}
              </div>

              {r.started_at && (
                <div style={{ color: "#383838", fontSize: 11, marginTop: 1 }}>
                  {new Date(r.started_at).toLocaleString()}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}