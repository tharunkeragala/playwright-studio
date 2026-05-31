require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { WebSocketServer } = require('ws');
const http = require('http');
const path = require('path');
const { initDatabase, getPool, sql } = require('./db');
const { runTestCase, parseTestScript } = require('./runner');
const recorder = require('./recorder');
const { cancelRun } = require('./runner'); 

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());
app.use('/screenshots', express.static(path.join(__dirname, 'screenshots')));

// WebSocket broadcast
const clients = new Set();
wss.on('connection', (ws) => {
  clients.add(ws);
  ws.on('close', () => clients.delete(ws));
});

function broadcast(data) {
  const msg = JSON.stringify(data);
  clients.forEach(ws => {
    if (ws.readyState === 1) ws.send(msg);
  });
}

// ─── SUITES ───────────────────────────────────────────────────────────────────

app.get('/api/suites', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT s.*, COUNT(tc.id) as test_count
      FROM TestSuites s
      LEFT JOIN TestCases tc ON tc.suite_id = s.id
      GROUP BY s.id, s.name, s.description, s.created_at, s.updated_at
      ORDER BY s.created_at DESC
    `);
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/suites', async (req, res) => {
  try {
    const { name, description } = req.body;
    const pool = await getPool();
    const result = await pool.request()
      .input('name', sql.NVarChar, name)
      .input('description', sql.NVarChar, description || '')
      .query(`
        INSERT INTO TestSuites (name, description)
        OUTPUT INSERTED.*
        VALUES (@name, @description)
      `);
    res.json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/suites/:id', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('id', sql.UniqueIdentifier, req.params.id)
      .query('DELETE FROM TestSuites WHERE id = @id');
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── TEST CASES ───────────────────────────────────────────────────────────────

app.get('/api/suites/:suiteId/tests', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('suite_id', sql.UniqueIdentifier, req.params.suiteId)
      .query('SELECT * FROM TestCases WHERE suite_id = @suite_id ORDER BY created_at DESC');
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tests', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT tc.*, s.name as suite_name
      FROM TestCases tc
      LEFT JOIN TestSuites s ON s.id = tc.suite_id
      ORDER BY tc.created_at DESC
    `);
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tests/:id', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.UniqueIdentifier, req.params.id)
      .query('SELECT * FROM TestCases WHERE id = @id');
    if (!result.recordset.length) return res.status(404).json({ error: 'Not found' });
    res.json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tests', async (req, res) => {
  try {
    const { suite_id, name, description, script, tags } = req.body;
    const pool = await getPool();
    const result = await pool.request()
      .input('suite_id', sql.UniqueIdentifier, suite_id)
      .input('name', sql.NVarChar, name)
      .input('description', sql.NVarChar, description || '')
      .input('script', sql.NVarChar(sql.MAX), script)
      .input('tags', sql.NVarChar, tags || '')
      .query(`
        INSERT INTO TestCases (suite_id, name, description, script, tags)
        OUTPUT INSERTED.*
        VALUES (@suite_id, @name, @description, @script, @tags)
      `);
    res.json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/tests/:id', async (req, res) => {
  try {
    const { name, description, script, tags } = req.body;
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.UniqueIdentifier, req.params.id)
      .input('name', sql.NVarChar, name)
      .input('description', sql.NVarChar, description || '')
      .input('script', sql.NVarChar(sql.MAX), script)
      .input('tags', sql.NVarChar, tags || '')
      .query(`
        UPDATE TestCases SET name=@name, description=@description, script=@script, tags=@tags, updated_at=GETDATE()
        OUTPUT INSERTED.*
        WHERE id=@id
      `);
    res.json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/tests/:id', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('id', sql.UniqueIdentifier, req.params.id)
      .query('DELETE FROM TestCases WHERE id = @id');
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── TEST RUNS ────────────────────────────────────────────────────────────────

app.post('/api/tests/:id/run', async (req, res) => {
  try {
    const runId = await runTestCase(req.params.id, broadcast);
    res.json({ runId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tests/:id/runs', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('test_case_id', sql.UniqueIdentifier, req.params.id)
      .query('SELECT * FROM TestRuns WHERE test_case_id = @test_case_id ORDER BY created_at DESC');
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/runs/:runId/steps', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('run_id', sql.UniqueIdentifier, req.params.runId)
      .query('SELECT * FROM TestSteps WHERE run_id = @run_id ORDER BY step_number ASC');
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/runs/:runId', async (req, res) => {
  try {
    const pool = await getPool();
    const runRes = await pool.request()
      .input('id', sql.UniqueIdentifier, req.params.runId)
      .query('SELECT * FROM TestRuns WHERE id = @id');
    const stepsRes = await pool.request()
      .input('run_id', sql.UniqueIdentifier, req.params.runId)
      .query('SELECT * FROM TestSteps WHERE run_id = @run_id ORDER BY step_number ASC');
    res.json({ run: runRes.recordset[0], steps: stepsRes.recordset });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/runs/:runId/cancel
app.post('/api/runs/:runId/cancel', (req, res) => {
  const { runId } = req.params;
 
  const found = cancelRun(runId);
 
  if (!found) {
    // Run already finished or ID is wrong
    return res.status(404).json({ error: 'No active run with that ID' });
  }
 
  // cancelRun() already closed the browser; the WS will emit run_completed shortly
  res.json({ ok: true, message: 'Cancellation signal sent' });
});

// Parse steps preview
app.post('/api/parse-steps', (req, res) => {
  try {
    const { script } = req.body;
    const steps = parseTestScript(script);
    res.json(steps);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Stats
app.get('/api/stats', async (req, res) => {
  try {
    const pool = await getPool();
    const stats = await pool.request().query(`
      SELECT
        (SELECT COUNT(*) FROM TestSuites) as total_suites,
        (SELECT COUNT(*) FROM TestCases) as total_tests,
        (SELECT COUNT(*) FROM TestRuns) as total_runs,
        (SELECT COUNT(*) FROM TestRuns WHERE status='passed') as passed_runs,
        (SELECT COUNT(*) FROM TestRuns WHERE status='failed') as failed_runs,
        (SELECT AVG(duration_ms) FROM TestRuns WHERE status IN ('passed','failed')) as avg_duration
    `);
    res.json(stats.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3001;

initDatabase()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`🚀 Playwright Studio backend running on port ${PORT}`);
      console.log(`📡 WebSocket server ready`);
    });
  })
  .catch(err => {
    console.error('❌ Failed to initialize database:', err.message);
    console.log('⚠️  Starting without DB (demo mode)');
    server.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT} (no DB)`);
    });
  });


// ─── RECORDER ───────────────────────────────────────────────────────────────

app.post('/api/recorder/start', async (req, res) => {
  try {
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({
        error: 'URL required'
      });
    }

    const sessionId = await recorder.start(url, broadcast);

    res.json({ sessionId });

  } catch (err) {
    res.status(500).json({
      error: err.message
    });
  }
});

app.post('/api/recorder/stop/:id', async (req, res) => {
  try {
    const result = await recorder.stop(req.params.id);

    res.json(result);

  } catch (err) {
    res.status(500).json({
      error: err.message
    });
  }
});

