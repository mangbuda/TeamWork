import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'planner.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#3B82F6',
    is_active INTEGER NOT NULL DEFAULT 1,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    code TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#6366F1',
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    client_id INTEGER,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'In Progress',
    priority TEXT NOT NULL DEFAULT 'Medium',
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    has_target_range INTEGER NOT NULL DEFAULT 0,
    include_weekend INTEGER NOT NULL DEFAULT 0,
    target_value REAL,
    progress_value REAL,
    plan_mandays REAL,
    effort_mandays REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tasks_member_dates ON tasks(member_id, start_date, end_date);
  CREATE INDEX IF NOT EXISTS idx_tasks_dates ON tasks(start_date, end_date);
`);

// Auto-migration for existing databases
const memberCols = db.prepare('PRAGMA table_info(members)').all() as Array<{ name: string }>;
if (!memberCols.some((c) => c.name === 'is_admin')) {
  db.exec('ALTER TABLE members ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;');
}

const taskCols = db.prepare('PRAGMA table_info(tasks)').all() as Array<{ name: string }>;
const colNames = new Set(taskCols.map((c) => c.name));
if (!colNames.has('include_weekend')) {
  db.exec('ALTER TABLE tasks ADD COLUMN include_weekend INTEGER NOT NULL DEFAULT 0;');
}
if (!colNames.has('target_value')) {
  db.exec('ALTER TABLE tasks ADD COLUMN target_value REAL;');
}
if (!colNames.has('progress_value')) {
  db.exec('ALTER TABLE tasks ADD COLUMN progress_value REAL;');
}
if (!colNames.has('plan_mandays')) {
  db.exec('ALTER TABLE tasks ADD COLUMN plan_mandays REAL;');
}
if (!colNames.has('effort_mandays')) {
  db.exec('ALTER TABLE tasks ADD COLUMN effort_mandays REAL;');
}
