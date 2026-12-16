import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { seedIfEmpty } from './seed.js';

seedIfEmpty();

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

function todayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isWeekendStr(ymd: string): boolean {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return false;
  const day = new Date(y, m - 1, d).getDay();
  return day === 0 || day === 6;
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function makeDefaultAvatar(name: string, color: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = parts.length >= 2
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : (name.slice(0, 2) || 'TM').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <rect width="120" height="120" rx="60" fill="${color}"/>
    <text x="60" y="72" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="40" font-weight="700" fill="#ffffff">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// ================= MEMBERS =================
app.get('/api/members', (req, res) => {
  const activeOnly = req.query.activeOnly === 'true';
  const excludeAdmin = req.query.excludeAdmin === 'true';
  const conds: string[] = [];
  if (activeOnly) conds.push('is_active = 1');
  if (excludeAdmin) conds.push('is_admin = 0');
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const sql = `SELECT * FROM members ${where} ORDER BY is_active DESC, name ASC`;
  const rows = db.prepare(sql).all();
  res.json(rows);
});

app.post('/api/members', (req, res) => {
  const { name, role = '', avatar_url = '', color = '#3B82F6', is_active = 1 } = req.body ?? {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Nama member wajib diisi' });
  }
  const cleanName = String(name).trim();
  const cleanColor = String(color || '#3B82F6');
  const finalAvatar = String(avatar_url || '').trim() || makeDefaultAvatar(cleanName, cleanColor);
  const now = new Date().toISOString();

  const info = db
    .prepare(
      'INSERT INTO members (name, role, avatar_url, color, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(cleanName, String(role || '').trim(), finalAvatar, cleanColor, is_active ? 1 : 0, now);

  const created = db.prepare('SELECT * FROM members WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.put('/api/members/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Member tidak ditemukan' });

  const { name, role, avatar_url, color, is_active } = req.body ?? {};
  const nextName = name !== undefined ? String(name).trim() : String(existing.name);
  if (!nextName) return res.status(400).json({ error: 'Nama member tidak boleh kosong' });

  const nextRole = role !== undefined ? String(role).trim() : String(existing.role);
  const nextColor = color !== undefined ? String(color) : String(existing.color);
  const nextAvatar =
    avatar_url !== undefined
      ? String(avatar_url).trim() || makeDefaultAvatar(nextName, nextColor)
      : String(existing.avatar_url);
  const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : Number(existing.is_active);

  db.prepare(
    'UPDATE members SET name = ?, role = ?, avatar_url = ?, color = ?, is_active = ? WHERE id = ?'
  ).run(nextName, nextRole, nextAvatar, nextColor, nextActive, id);

  const updated = db.prepare('SELECT * FROM members WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/members/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM members WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Member tidak ditemukan' });
  res.json({ deleted: true });
});

// ================= CLIENTS =================
app.get('/api/clients', (_req, res) => {
  const rows = db
    .prepare(`
      SELECT c.*, COUNT(t.id) as task_count
      FROM clients c
      LEFT JOIN tasks t ON t.client_id = c.id
      GROUP BY c.id
      ORDER BY c.name ASC
    `)
    .all();
  res.json(rows);
});

app.post('/api/clients', (req, res) => {
  const { name, code = '', color = '#6366F1', description = '' } = req.body ?? {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Nama client wajib diisi' });
  }
  const cleanName = String(name).trim();
  const cleanCode = String(code || cleanName.slice(0, 6).toUpperCase()).trim();
  const now = new Date().toISOString();

  try {
    const info = db
      .prepare('INSERT INTO clients (name, code, color, description, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(cleanName, cleanCode, String(color || '#6366F1'), String(description || '').trim(), now);
    const created = db.prepare('SELECT *, 0 as task_count FROM clients WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('UNIQUE')) {
      return res.status(409).json({ error: 'Nama client sudah ada' });
    }
    throw err;
  }
});

app.put('/api/clients/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Client tidak ditemukan' });

  const { name, code, color, description } = req.body ?? {};
  const nextName = name !== undefined ? String(name).trim() : String(existing.name);
  if (!nextName) return res.status(400).json({ error: 'Nama client tidak boleh kosong' });

  try {
    db.prepare('UPDATE clients SET name = ?, code = ?, color = ?, description = ? WHERE id = ?').run(
      nextName,
      code !== undefined ? String(code).trim() : String(existing.code),
      color !== undefined ? String(color) : String(existing.color),
      description !== undefined ? String(description).trim() : String(existing.description),
      id
    );
    const updated = db
      .prepare(`
        SELECT c.*, COUNT(t.id) as task_count
        FROM clients c
        LEFT JOIN tasks t ON t.client_id = c.id
        WHERE c.id = ?
        GROUP BY c.id
      `)
      .get(id);
    res.json(updated);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('UNIQUE')) {
      return res.status(409).json({ error: 'Nama client sudah digunakan' });
    }
    throw err;
  }
});

app.delete('/api/clients/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM clients WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Client tidak ditemukan' });
  res.json({ deleted: true });
});

// ================= TASKS =================
const TASK_SELECT = `
  SELECT
    t.*,
    m.name as member_name,
    m.is_active as member_is_active,
    m.is_admin as member_is_admin,
    c.name as client_name,
    c.code as client_code,
    c.color as client_color
  FROM tasks t
  JOIN members m ON m.id = t.member_id
  LEFT JOIN clients c ON c.id = t.client_id
`;

function resolveDates(body: Record<string, unknown>, fallbackDate?: string) {
  const rawStart = typeof body.start_date === 'string' ? body.start_date.trim() : '';
  const rawEnd = typeof body.end_date === 'string' ? body.end_date.trim() : '';
  const baseDate =
    (typeof body.clicked_date === 'string' && body.clicked_date.trim()) ||
    fallbackDate ||
    todayStr();

  let start_date: string;
  let end_date: string;
  let has_target_range = 0;

  if (!rawStart && !rawEnd) {
    start_date = baseDate;
    end_date = baseDate;
    has_target_range = 0;
  } else if (rawStart && !rawEnd) {
    start_date = rawStart;
    end_date = rawStart;
    has_target_range = 1;
  } else if (!rawStart && rawEnd) {
    start_date = baseDate <= rawEnd ? baseDate : rawEnd;
    end_date = rawEnd;
    has_target_range = 1;
  } else {
    start_date = rawStart <= rawEnd ? rawStart : rawEnd;
    end_date = rawStart <= rawEnd ? rawEnd : rawStart;
    has_target_range = 1;
  }
  return { start_date, end_date, has_target_range };
}

app.get('/api/tasks', (req, res) => {
  const { start, end, memberId, clientId, activeMembersOnly, excludeAdmin } = req.query;
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (start && end) {
    conditions.push('t.start_date <= ? AND t.end_date >= ?');
    params.push(String(end), String(start));
  } else if (start) {
    conditions.push('t.end_date >= ?');
    params.push(String(start));
  } else if (end) {
    conditions.push('t.start_date <= ?');
    params.push(String(end));
  }

  if (memberId) {
    conditions.push('t.member_id = ?');
    params.push(Number(memberId));
  }
  if (clientId) {
    conditions.push('t.client_id = ?');
    params.push(Number(clientId));
  }
  if (activeMembersOnly === 'true') {
    conditions.push('m.is_active = 1');
  }
  if (excludeAdmin === 'true') {
    conditions.push('m.is_admin = 0');
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`${TASK_SELECT} ${where} ORDER BY t.start_date ASC, t.id DESC`)
    .all(...params);
  res.json(rows);
});

app.post('/api/tasks', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const memberId = Number(body.member_id);
  const title = typeof body.title === 'string' ? body.title.trim() : '';

  if (!memberId) return res.status(400).json({ error: 'Member wajib dipilih' });
  if (!title) return res.status(400).json({ error: 'Judul task wajib diisi' });

  const clientId = body.client_id ? Number(body.client_id) : null;
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const status = typeof body.status === 'string' && body.status ? body.status : 'In Progress';
  const priority = typeof body.priority === 'string' && body.priority ? body.priority : 'Medium';
  const { start_date, end_date, has_target_range } = resolveDates(body);
  const include_weekend =
    body.include_weekend !== undefined
      ? body.include_weekend
        ? 1
        : 0
      : start_date === end_date && isWeekendStr(start_date)
      ? 1
      : 0;
  const target_value = parseOptionalNumber(body.target_value);
  const progress_value = parseOptionalNumber(body.progress_value);
  const plan_mandays = parseOptionalNumber(body.plan_mandays);
  const effort_mandays = parseOptionalNumber(body.effort_mandays);
  const now = new Date().toISOString();

  const info = db
    .prepare(`
      INSERT INTO tasks (member_id, client_id, title, description, status, priority, start_date, end_date, has_target_range, include_weekend, target_value, progress_value, plan_mandays, effort_mandays, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      memberId,
      clientId,
      title,
      description,
      status,
      priority,
      start_date,
      end_date,
      has_target_range,
      include_weekend,
      target_value,
      progress_value,
      plan_mandays,
      effort_mandays,
      now,
      now
    );

  const created = db.prepare(`${TASK_SELECT} WHERE t.id = ?`).get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.post('/api/tasks/bulk', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const memberId = Number(body.member_id);
  const items = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];

  if (!memberId) return res.status(400).json({ error: 'Team member wajib dipilih' });
  if (items.length === 0) return res.status(400).json({ error: 'Tidak ada data task untuk diupload' });

  const member = db.prepare('SELECT id FROM members WHERE id = ?').get(memberId);
  if (!member) return res.status(404).json({ error: 'Team member tidak ditemukan' });

  const allClients = db.prepare('SELECT id, name, code FROM clients').all() as Array<{
    id: number;
    name: string;
    code: string;
  }>;
  const clientLookup = new Map<string, number>();
  for (const c of allClients) {
    if (c.code) clientLookup.set(c.code.trim().toUpperCase(), c.id);
    if (c.name) clientLookup.set(c.name.trim().toUpperCase(), c.id);
  }

  const insertStmt = db.prepare(`
    INSERT INTO tasks (member_id, client_id, title, description, status, priority, start_date, end_date, has_target_range, include_weekend, created_at, updated_at)
    VALUES (?, ?, ?, '', 'In Progress', 'Medium', ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];

  db.prepare('BEGIN').run();
  try {
    items.forEach((item, idx) => {
      const rowNum = idx + 1;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const rawStart = typeof item.start_date === 'string' ? item.start_date.trim() : '';
      const rawEnd = typeof item.end_date === 'string' ? item.end_date.trim() : '';
      const rawCode = typeof item.client_code === 'string' ? item.client_code.trim() : '';

      if (!title || !rawStart) {
        skipped++;
        errors.push(`Baris ${rowNum}: task dan tanggal start wajib diisi`);
        return;
      }

      const startDate = rawEnd && rawEnd < rawStart ? rawEnd : rawStart;
      const endDate = rawEnd ? (rawEnd < rawStart ? rawStart : rawEnd) : rawStart;
      const hasRange = rawEnd ? 1 : 0;
      const includeWeekend = startDate === endDate && isWeekendStr(startDate) ? 1 : 0;
      const clientId = rawCode ? clientLookup.get(rawCode.toUpperCase()) ?? null : null;

      insertStmt.run(memberId, clientId, title, startDate, endDate, hasRange, includeWeekend, now, now);
      inserted++;
    });
    db.prepare('COMMIT').run();
  } catch (err) {
    db.prepare('ROLLBACK').run();
    throw err;
  }

  res.status(201).json({ inserted, skipped, errors });
});

app.put('/api/tasks/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Task tidak ditemukan' });

  const body = (req.body ?? {}) as Record<string, unknown>;
  const memberId = body.member_id !== undefined ? Number(body.member_id) : Number(existing.member_id);
  const clientId =
    body.client_id !== undefined ? (body.client_id ? Number(body.client_id) : null) : (existing.client_id as number | null);
  const title = body.title !== undefined ? String(body.title).trim() : String(existing.title);
  if (!title) return res.status(400).json({ error: 'Judul task tidak boleh kosong' });

  const description = body.description !== undefined ? String(body.description).trim() : String(existing.description);
  const status = body.status !== undefined ? String(body.status) : String(existing.status);
  const priority = body.priority !== undefined ? String(body.priority) : String(existing.priority);

  let start_date = String(existing.start_date);
  let end_date = String(existing.end_date);
  let has_target_range = Number(existing.has_target_range);
  const include_weekend =
    body.include_weekend !== undefined
      ? body.include_weekend
        ? 1
        : 0
      : Number(existing.include_weekend ?? 0);
  const target_value =
    body.target_value !== undefined
      ? parseOptionalNumber(body.target_value)
      : (existing.target_value as number | null) ?? null;
  const progress_value =
    body.progress_value !== undefined
      ? parseOptionalNumber(body.progress_value)
      : (existing.progress_value as number | null) ?? null;
  const plan_mandays =
    body.plan_mandays !== undefined
      ? parseOptionalNumber(body.plan_mandays)
      : (existing.plan_mandays as number | null) ?? null;
  const effort_mandays =
    body.effort_mandays !== undefined
      ? parseOptionalNumber(body.effort_mandays)
      : (existing.effort_mandays as number | null) ?? null;

  if (body.start_date !== undefined || body.end_date !== undefined) {
    const resolved = resolveDates(body, String(existing.start_date));
    start_date = resolved.start_date;
    end_date = resolved.end_date;
    has_target_range = resolved.has_target_range;
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE tasks
    SET member_id = ?, client_id = ?, title = ?, description = ?, status = ?, priority = ?, start_date = ?, end_date = ?, has_target_range = ?, include_weekend = ?, target_value = ?, progress_value = ?, plan_mandays = ?, effort_mandays = ?, updated_at = ?
    WHERE id = ?
  `).run(
    memberId,
    clientId,
    title,
    description,
    status,
    priority,
    start_date,
    end_date,
    has_target_range,
    include_weekend,
    target_value,
    progress_value,
    plan_mandays,
    effort_mandays,
    now,
    id
  );

  const updated = db.prepare(`${TASK_SELECT} WHERE t.id = ?`).get(id);
  res.json(updated);
});

app.delete('/api/tasks/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Task tidak ditemukan' });
  res.json({ deleted: true });
});

// ================= DASHBOARDS =================
app.get('/api/dashboard/monthly', (req, res) => {
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const month = Number(req.query.month) || now.getMonth() + 1;
  const today = typeof req.query.today === 'string' && req.query.today ? req.query.today : todayStr();
  const excludeAdmin = req.query.excludeAdmin === 'true';

  const monthStr = String(month).padStart(2, '0');
  const monthStart = `${year}-${monthStr}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${monthStr}-${String(lastDay).padStart(2, '0')}`;

  const adminMemberClause = excludeAdmin ? ' AND is_admin = 0' : '';
  const adminTaskClause = excludeAdmin ? ' AND m.is_admin = 0' : '';

  const activeMembers = db
    .prepare(`SELECT * FROM members WHERE is_active = 1${adminMemberClause} ORDER BY name ASC`)
    .all();
  const monthTasks = db
    .prepare(`
      ${TASK_SELECT}
      WHERE m.is_active = 1${adminTaskClause} AND t.start_date <= ? AND t.end_date >= ?
      ORDER BY t.start_date ASC, t.id DESC
    `)
    .all(monthEnd, monthStart);

  const todayWeekendClause = isWeekendStr(today) ? ' AND t.include_weekend = 1' : '';
  const todayTasks = db
    .prepare(`
      ${TASK_SELECT}
      WHERE m.is_active = 1${adminTaskClause} AND t.start_date <= ? AND t.end_date >= ?${todayWeekendClause}
      ORDER BY t.priority DESC, t.id DESC
    `)
    .all(today, today);

  res.json({
    year,
    month,
    today,
    monthStart,
    monthEnd,
    members: activeMembers,
    todayTasks,
    monthTasks,
  });
});

app.get('/api/dashboard/yearly', (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const excludeAdmin = req.query.excludeAdmin === 'true';
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const adminMemberClause = excludeAdmin ? ' AND is_admin = 0' : '';
  const adminTaskClause = excludeAdmin ? ' AND m.is_admin = 0' : '';

  const activeMembers = db
    .prepare(`SELECT * FROM members WHERE is_active = 1${adminMemberClause} ORDER BY name ASC`)
    .all();
  const yearTasks = db
    .prepare(`
      ${TASK_SELECT}
      WHERE m.is_active = 1${adminTaskClause} AND t.start_date <= ? AND t.end_date >= ?
      ORDER BY t.start_date DESC, t.id DESC
    `)
    .all(yearEnd, yearStart);

  res.json({
    year,
    members: activeMembers,
    tasks: yearTasks,
  });
});

// Serve production frontend if built
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
