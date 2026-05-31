const sql = require('mssql');

const config = {
  server: process.env.DB_SERVER || 'localhost',
  database: process.env.DB_NAME || 'PlaywrightStudio',
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || 'YourPassword123!',
  port: parseInt(process.env.DB_PORT || '1433'),
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: true,
    enableArithAbort: true,
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

let pool = null;

async function getPool() {
  if (!pool) {
    pool = await sql.connect(config);
  }
  return pool;
}

async function initDatabase() {
  const p = await getPool();

  await p.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='TestSuites' AND xtype='U')
    CREATE TABLE TestSuites (
      id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
      name NVARCHAR(255) NOT NULL,
      description NVARCHAR(1000),
      created_at DATETIME DEFAULT GETDATE(),
      updated_at DATETIME DEFAULT GETDATE()
    )
  `);

  await p.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='TestCases' AND xtype='U')
    CREATE TABLE TestCases (
      id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
      suite_id UNIQUEIDENTIFIER REFERENCES TestSuites(id) ON DELETE CASCADE,
      name NVARCHAR(255) NOT NULL,
      description NVARCHAR(1000),
      script NVARCHAR(MAX) NOT NULL,
      tags NVARCHAR(500),
      status NVARCHAR(50) DEFAULT 'idle',
      created_at DATETIME DEFAULT GETDATE(),
      updated_at DATETIME DEFAULT GETDATE()
    )
  `);

  await p.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='TestRuns' AND xtype='U')
    CREATE TABLE TestRuns (
      id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
      test_case_id UNIQUEIDENTIFIER REFERENCES TestCases(id) ON DELETE CASCADE,
      status NVARCHAR(50) DEFAULT 'pending',
      started_at DATETIME,
      completed_at DATETIME,
      duration_ms INT,
      error_message NVARCHAR(MAX),
      screenshot_path NVARCHAR(500),
      created_at DATETIME DEFAULT GETDATE()
    )
  `);

  await p.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='TestSteps' AND xtype='U')
    CREATE TABLE TestSteps (
      id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
      run_id UNIQUEIDENTIFIER REFERENCES TestRuns(id) ON DELETE CASCADE,
      step_number INT NOT NULL,
      action NVARCHAR(500) NOT NULL,
      selector NVARCHAR(500),
      value NVARCHAR(500),
      status NVARCHAR(50) DEFAULT 'pending',
      duration_ms INT,
      screenshot_path NVARCHAR(500),
      error_message NVARCHAR(MAX),
      created_at DATETIME DEFAULT GETDATE()
    )
  `);

  console.log('✅ Database initialized');
}

module.exports = { getPool, initDatabase, sql };
