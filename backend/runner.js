const { chromium } = require('playwright');
const { getPool, sql } = require('./db');
const path = require('path');
const fs = require('fs');

const screenshotsDir = path.join(__dirname, 'screenshots');
if (!fs.existsSync(screenshotsDir)) {
  fs.mkdirSync(screenshotsDir, { recursive: true });
}

// ── Active run registry ─────────────────────────────────────────────
const activeRuns = {};

// Cancel run
function cancelRun(runId) {
  const ctrl = activeRuns[runId];
  if (!ctrl) return false;
  ctrl.abort();
  return true;
}

// ── Selector Normalization ───────────────────────────────────────────

function normalizeSelector(raw) {
  if (!raw) return raw;

  if (typeof raw === 'object') return raw;

  let s = String(raw).trim();

  // Remove accidental quotes from DB
  if (
    (s.startsWith("'") && s.endsWith("'")) ||
    (s.startsWith('"') && s.endsWith('"'))
  ) {
    s = s.slice(1, -1);
  }

  // XPath
  if (s.startsWith('xpath=')) {
    return { xpath: s.slice(6) };
  }

  // data-testid
  if (s.startsWith('data-testid=')) {
    return { testid: s.slice(13) };
  }

  // name
  if (s.startsWith('name=')) {
    return { name: s.slice(5) };
  }

  // id
  if (s.startsWith('id=')) {
    return { id: s.slice(3) };
  }

  // fallback CSS
  return { css: s };
}

function resolveLocator(page, selector) {
  if (!selector) throw new Error('Selector is null or undefined');

  const s = normalizeSelector(selector);

  if (typeof s === 'string') {
    return page.locator(s);
  }

  if (s.id) return page.locator(`#${s.id}`);

  if (s.xpath) return page.locator(`xpath=${s.xpath}`);

  if (s.name) return page.locator(`[name="${s.name}"]`);

  if (s.testid) return page.getByTestId(s.testid);

  if (s.css) return page.locator(s.css);

  throw new Error(`Cannot resolve selector: ${JSON.stringify(selector)}`);
}

// ── Script parser ────────────────────────────────────────────────────

function parseTestScript(script) {
  const steps = [];
  const lines = script
    .split('\n')
    .filter(l => l.trim() && !l.trim().startsWith('//'));

  for (const line of lines) {
    const t = line.trim();
    let m;

    if ((m = t.match(/await page\.goto\(['"`](.+?)['"`]/))) {
      steps.push({ action: 'navigate', value: m[1], raw: t });

    } else if ((m = t.match(/await page\.click\((.+)\)/))) {
      steps.push({ action: 'click', selector: m[1], raw: t });

    } else if ((m = t.match(/await page\.fill\((.+),\s*['"`](.*)['"`]\)/))) {
      steps.push({ action: 'fill', selector: m[1], value: m[2], raw: t });

    } else if ((m = t.match(/await page\.type\((.+),\s*['"`](.*)['"`]\)/))) {
      steps.push({ action: 'type', selector: m[1], value: m[2], raw: t });

    } else if ((m = t.match(/await page\.waitForSelector\(['"`](.+?)['"`]\)/))) {
      steps.push({ action: 'waitForSelector', selector: m[1], raw: t });

    } else if ((m = t.match(/await page\.waitForTimeout\((\d+)\)/))) {
      steps.push({ action: 'wait', value: m[1], raw: t });

    } else {
      steps.push({ action: 'custom', raw: t });
    }
  }

  return steps;
}

// ── Runner ───────────────────────────────────────────────────────────

async function runTestCase(testCaseId, broadcast) {
  const pool = await getPool();

  const tcResult = await pool.request()
    .input('id', sql.UniqueIdentifier, testCaseId)
    .query('SELECT * FROM TestCases WHERE id = @id');

  if (!tcResult.recordset.length) throw new Error('Test case not found');
  const testCase = tcResult.recordset[0];

  const runResult = await pool.request()
    .input('test_case_id', sql.UniqueIdentifier, testCaseId)
    .input('status', sql.NVarChar, 'running')
    .input('started_at', sql.DateTime, new Date())
    .query(`
      INSERT INTO TestRuns (test_case_id, status, started_at)
      OUTPUT INSERTED.id
      VALUES (@test_case_id, @status, @started_at)
    `);

  const runId = runResult.recordset[0].id;
  const startTime = Date.now();

  const abortCtrl = new AbortController();
  activeRuns[runId] = abortCtrl;

  const isAborted = () => abortCtrl.signal.aborted;

  broadcast({ type: 'run_started', runId, testCaseId });

  const steps = parseTestScript(testCase.script);

  let browser = null;

  try {
    browser = await chromium.launch({ headless: true });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
    });

    const page = await context.newPage();

    const client = await context.newCDPSession(page);
    await client.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 60,
      everyNthFrame: 1,
    });

    client.on('Page.screencastFrame', async (event) => {
      try {
        broadcast({
          type: 'live_frame',
          runId,
          frame: event.data,
        });
        await client.send('Page.screencastFrameAck', {
          sessionId: event.sessionId,
        });
      } catch (_) {}
    });

    for (let i = 0; i < steps.length; i++) {
      if (isAborted()) {
        broadcast({ type: 'run_aborted', runId, stoppedAtStep: i + 1 });
        break;
      }

      const step = steps[i];

      const stepResult = await pool.request()
        .input('run_id', sql.UniqueIdentifier, runId)
        .input('step_number', sql.Int, i + 1)
        .input('action', sql.NVarChar, step.action)
        .input('selector', sql.NVarChar, JSON.stringify(step.selector || null))
        .input('value', sql.NVarChar, step.value || null)
        .input('status', sql.NVarChar, 'running')
        .query(`
          INSERT INTO TestSteps (run_id, step_number, action, selector, value, status)
          OUTPUT INSERTED.id
          VALUES (@run_id, @step_number, @action, @selector, @value, @status)
        `);

      const stepId = stepResult.recordset[0].id;

      broadcast({
        type: 'step_started',
        runId,
        stepId,
        stepNum: i + 1,
        step,
        total: steps.length,
      });

      const ssPath = path.join(screenshotsDir, `${runId}_step${i + 1}.png`);

      try {
        switch (step.action) {
          case 'navigate':
            await page.goto(step.value, { waitUntil: 'domcontentloaded' });
            break;

          case 'click': {
            const locator = resolveLocator(page, step.selector);
            await locator.click();
            break;
          }

          case 'fill': {
            const locator = resolveLocator(page, step.selector);
            await locator.fill(step.value || '');
            break;
          }

          case 'type': {
            const locator = resolveLocator(page, step.selector);
            await locator.pressSequentially(step.value || '');
            break;
          }

          case 'waitForSelector': {
            const locator = resolveLocator(page, step.selector);
            await locator.waitFor({ state: 'visible' });
            break;
          }

          case 'wait':
            await page.waitForTimeout(parseInt(step.value, 10));
            break;

          default:
            break;
        }

        await page.screenshot({ path: ssPath }).catch(() => {});

        await pool.request()
          .input('id', sql.UniqueIdentifier, stepId)
          .input('status', sql.NVarChar, 'passed')
          .input('screenshot_path', sql.NVarChar, ssPath)
          .query(`
            UPDATE TestSteps
            SET status = @status, screenshot_path = @screenshot_path
            WHERE id = @id
          `);

        broadcast({
          type: 'step_completed',
          runId,
          stepId,
          stepNum: i + 1,
          status: 'passed',
          screenshotPath: `/screenshots/${runId}_step${i + 1}.png`,
        });

      } catch (err) {
        await page.screenshot({ path: ssPath }).catch(() => {});

        await pool.request()
          .input('id', sql.UniqueIdentifier, stepId)
          .input('status', sql.NVarChar, 'failed')
          .input('error_message', sql.NVarChar, err.message)
          .input('screenshot_path', sql.NVarChar, ssPath)
          .query(`
            UPDATE TestSteps
            SET status = @status,
                error_message = @error_message,
                screenshot_path = @screenshot_path
            WHERE id = @id
          `);

        broadcast({
          type: 'step_failed',
          runId,
          stepId,
          stepNum: i + 1,
          status: 'failed',
          error: err.message,
          screenshotPath: `/screenshots/${runId}_step${i + 1}.png`,
        });

        throw err;
      }
    }

    const finalStatus = isAborted() ? 'aborted' : 'passed';
    const duration = Date.now() - startTime;

    await pool.request()
      .input('id', sql.UniqueIdentifier, runId)
      .input('status', sql.NVarChar, finalStatus)
      .input('completed_at', sql.DateTime, new Date())
      .input('duration_ms', sql.Int, duration)
      .query(`
        UPDATE TestRuns
        SET status = @status,
            completed_at = @completed_at,
            duration_ms = @duration_ms
        WHERE id = @id
      `);

    broadcast({
      type: 'run_completed',
      runId,
      status: finalStatus,
      duration,
    });

  } catch (err) {
    const duration = Date.now() - startTime;

    await pool.request()
      .input('id', sql.UniqueIdentifier, runId)
      .input('status', sql.NVarChar, 'failed')
      .input('completed_at', sql.DateTime, new Date())
      .input('duration_ms', sql.Int, duration)
      .query(`
        UPDATE TestRuns
        SET status = @status,
            completed_at = @completed_at,
            duration_ms = @duration_ms
        WHERE id = @id
      `);

    broadcast({
      type: 'run_completed',
      runId,
      status: 'failed',
      error: err.message,
    });

  } finally {
    delete activeRuns[runId];
    if (browser) await browser.close().catch(() => {});
  }

  return runId;
}

module.exports = { runTestCase, parseTestScript, cancelRun };