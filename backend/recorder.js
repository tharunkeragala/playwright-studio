const { chromium } = require('playwright');
const crypto = require('crypto');

const sessions = {};

/**
 * Build a selector string from a structured selector object.
 * Priority: id → xpath → name → testid → css → tag
 */
function selectorToString(sel) {
  if (!sel) return '';
  if (typeof sel === 'string') return sel;

  if (sel.id)     return `#${sel.id}`;
  if (sel.xpath)  return `xpath=${sel.xpath}`;
  if (sel.name)   return `[name="${sel.name}"]`;
  if (sel.testid) return `[data-testid="${sel.testid}"]`;
  if (sel.css)    return sel.css;
  if (sel.tag)    return sel.tag;

  return '';
}

/**
 * Convert recorded actions → Playwright script.
 * Deduplicates consecutive fill actions on the same selector (keeps last value).
 */
function generateScript(actions = []) {
  // Collapse consecutive fills on the same selector → keep only the final value
  const deduped = actions.reduce((acc, action) => {
    if (
      action.action === 'fill' &&
      acc.length > 0 &&
      acc[acc.length - 1].action === 'fill' &&
      JSON.stringify(acc[acc.length - 1].selector) === JSON.stringify(action.selector)
    ) {
      acc[acc.length - 1] = action; // replace with latest value
      return acc;
    }
    acc.push(action);
    return acc;
  }, []);

  return deduped
    .map((action) => {
      const sel = selectorToString(action.selector);

      switch (action.action) {
        case 'navigate':
          return `await page.goto('${action.url}');`;
        case 'click':
          return `await page.click('${sel}');`;
        case 'fill':
          return `await page.fill('${sel}', '${(action.value || '').replace(/'/g, "\\'")}');`;
        case 'select':
          return `await page.selectOption('${sel}', '${action.value}');`;
        case 'wait':
          return `await page.waitForTimeout(${action.value || 1000});`;
        default:
          return '';
      }
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * Start recording session.
 * broadcast(msg) — called for every recorded action so the server
 * can forward it to all connected WebSocket clients.
 */
async function start(url, broadcast) {
  const browser   = await chromium.launch({ headless: false });
  const page      = await browser.newPage();
  const sessionId = crypto.randomUUID();

  sessions[sessionId] = {
    browser,
    page,
    actions: [{ action: 'navigate', url }],
  };

  // ── Expose bridge: browser page → Node process ──────────────────────────
  // __recordAction is called from the injected script running inside the page.
  await page.exposeFunction('__recordAction', (action) => {
    const session = sessions[sessionId];
    if (!session) return;

    // Deduplicate rapid fill events in memory too
    const { actions } = session;
    if (
      action.action === 'fill' &&
      actions.length > 0 &&
      actions[actions.length - 1].action === 'fill' &&
      JSON.stringify(actions[actions.length - 1].selector) ===
        JSON.stringify(action.selector)
    ) {
      actions[actions.length - 1] = action; // update value in place
    } else {
      actions.push(action);
    }

    // Stream to all connected WebSocket clients
    broadcast({ type: 'record_action', sessionId, action });
  });

  // ── Inject listener script into every page / frame load ─────────────────
  await page.addInitScript(() => {
    // ── XPath builder ──────────────────────────────────────────────────────
    function getXPath(el) {
      if (!el || el.nodeType !== Node.ELEMENT_NODE) return '';
      const parts = [];
      let node = el;
      while (node && node.nodeType === Node.ELEMENT_NODE) {
        const tag      = node.tagName.toLowerCase();
        const parent   = node.parentNode;
        let   siblings = [];
        if (parent) {
          siblings = Array.from(parent.children).filter(
            (c) => c.tagName === node.tagName
          );
        }
        parts.unshift(siblings.length > 1
          ? `${tag}[${siblings.indexOf(node) + 1}]`
          : tag
        );
        node = parent;
      }
      return '/' + parts.join('/');
    }

    // ── Selector builder ───────────────────────────────────────────────────
    // Always captures ALL attributes; runner decides which to use.
    function getSelector(el) {
      if (!el) return null;
      return {
        id:     el.id                              || null,
        xpath:  getXPath(el),
        name:   el.getAttribute('name')            || null,
        testid: el.getAttribute('data-testid')     || null,
        tag:    el.tagName ? el.tagName.toLowerCase() : null,
      };
    }

    // ── Click ──────────────────────────────────────────────────────────────
    document.addEventListener('click', (e) => {
      window.__recordAction({ action: 'click', selector: getSelector(e.target) });
    }, true);

    // ── Fill (change fires when input loses focus — reliable final value) ──
    document.addEventListener('change', (e) => {
      const t   = e.target;
      const tag = t.tagName;
      const sel = getSelector(t);

      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        window.__recordAction({ action: 'fill',   selector: sel, value: t.value });
      }
      if (tag === 'SELECT') {
        window.__recordAction({ action: 'select', selector: sel, value: t.value });
      }
    }, true);

    // ── Live typing preview (debounced so UI shows current text) ──────────
    // We send fill on every input event; the Node bridge deduplicates them.
    document.addEventListener('input', (e) => {
      const t   = e.target;
      const tag = t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        window.__recordAction({
          action:   'fill',
          selector: getSelector(t),
          value:    t.value,
        });
      }
    }, true);
  });

  await page.goto(url);

  return sessionId;
}

/**
 * Stop recording session and return the captured actions + generated script.
 */
async function stop(sessionId) {
  const session = sessions[sessionId];
  if (!session) throw new Error('Session not found');

  const { actions } = session;
  const script      = generateScript(actions);

  if (session.browser) await session.browser.close().catch(() => {});

  delete sessions[sessionId];

  return { actions, script };
}

module.exports = { sessions, start, stop, generateScript, selectorToString };