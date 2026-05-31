# 🎭 Playwright Studio

A full-stack test automation management app built with **React**, **Node.js**, **Playwright**, and **MSSQL**.

## Features

- 📁 **Test Suites** — Organize tests into logical groups
- ✏️ **Script Editor** — Write Playwright scripts with step preview
- ⚡ **Live Runner** — Run tests with real-time step-by-step progress
- 📷 **Preview Panel** — Browse screenshots and run results
- 🗄️ **MSSQL Backend** — Persistent storage for tests and runs
- 📡 **WebSocket** — Live updates during test execution

---

## Prerequisites

- Node.js 18+
- Microsoft SQL Server (local or remote)
- Playwright browsers

---

## Quick Start

### 1. Clone / open in VS Code

```bash
# Open the workspace file
code playwright-studio.code-workspace
```

### 2. Install dependencies

```bash
# Backend
cd backend
npm install

# Install Playwright browsers
npx playwright install chromium

# Frontend
cd ../frontend
npm install
```

### 3. Configure database

```bash
cd backend
cp .env.example .env
# Edit .env with your MSSQL credentials
```

The app will **auto-create** the database tables on first run.

### 4. Start the app

**Terminal 1 — Backend:**
```bash
cd backend
npm run dev
# Runs on http://localhost:3001
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm start
# Opens http://localhost:3000
```

Or use the VS Code task: `Terminal > Run Task > Start All`

---

## MSSQL Setup

```sql
-- Create the database (run once in SSMS or sqlcmd)
CREATE DATABASE PlaywrightStudio;
```

Tables are auto-created by the app on startup.

---

## Writing Test Scripts

Scripts use Playwright syntax. Supported commands:

```javascript
// Navigate
await page.goto('https://example.com');

// Click
await page.click('#submit-btn');

// Fill form
await page.fill('input[name="email"]', 'test@example.com');

// Wait for element
await page.waitForSelector('.dashboard');

// Assert title
await expect(page).toHaveTitle('My App');

// Take screenshot
await page.screenshot();

// Wait
await page.waitForTimeout(1000);

// Select dropdown
await page.selectOption('select#role', 'admin');

// Check checkbox
await page.check('input#agree');
```

---

## Architecture

```
playwright-studio/
├── backend/
│   ├── server.js      # Express + WebSocket server
│   ├── db.js          # MSSQL connection + schema
│   ├── runner.js      # Playwright execution engine
│   └── screenshots/   # Auto-captured step screenshots
├── frontend/
│   └── src/
│       ├── App.js         # App shell + routing
│       ├── pages/
│       │   ├── Dashboard.js    # Stats overview
│       │   ├── TestSuites.js   # Suite management
│       │   ├── TestEditor.js   # Script editor
│       │   ├── TestRunner.js   # Live execution
│       │   └── PreviewPanel.js # Results + screenshots
│       └── App.css        # Dark industrial theme
└── playwright-studio.code-workspace
```

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/suites` | List all suites |
| POST | `/api/suites` | Create suite |
| GET | `/api/tests` | List all tests |
| POST | `/api/tests` | Create test |
| PUT | `/api/tests/:id` | Update test |
| POST | `/api/tests/:id/run` | Run a test |
| GET | `/api/runs/:id` | Get run + steps |
| GET | `/api/stats` | Dashboard stats |
| POST | `/api/parse-steps` | Preview steps |

WebSocket events: `run_started`, `step_started`, `step_completed`, `step_failed`, `run_completed`
