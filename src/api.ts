import type { Client, Member, MonthlyDashboardData, Task, YearlyDashboardData } from './types';
import { isSupabaseEnabled, supabase } from './supabaseClient';
import { getTodayYMD, isWeekend } from './utils/date';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Terjadi kesalahan pada server');
  }
  return res.json() as Promise<T>;
}

function makeDefaultAvatar(name: string, color: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : (name.slice(0, 2) || 'TM').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <rect width="120" height="120" rx="60" fill="${color}"/>
    <text x="60" y="72" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="40" font-weight="700" fill="#ffffff">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function resolveDates(
  data: Partial<Task> & { clicked_date?: string },
  fallbackDate?: string
): { start_date: string; end_date: string; has_target_range: number } {
  const rawStart = (data.start_date || '').trim();
  const rawEnd = (data.end_date || '').trim();
  const baseDate = (data.clicked_date || '').trim() || fallbackDate || getTodayYMD();

  if (!rawStart && !rawEnd) {
    return { start_date: baseDate, end_date: baseDate, has_target_range: 0 };
  }
  if (rawStart && !rawEnd) {
    return { start_date: rawStart, end_date: rawStart, has_target_range: 1 };
  }
  if (!rawStart && rawEnd) {
    return {
      start_date: baseDate <= rawEnd ? baseDate : rawEnd,
      end_date: rawEnd,
      has_target_range: 1,
    };
  }
  return rawStart <= rawEnd
    ? { start_date: rawStart, end_date: rawEnd, has_target_range: 1 }
    : { start_date: rawEnd, end_date: rawStart, has_target_range: 1 };
}

interface RawSupabaseTask
  extends Omit<
    Task,
    | 'member_name'
    | 'member_avatar'
    | 'member_is_active'
    | 'member_is_admin'
    | 'client_name'
    | 'client_code'
    | 'client_color'
  > {
  members?: { name: string; avatar_url: string; is_active: number; is_admin?: number } | null;
  clients?: { name: string; code: string; color: string } | null;
}

function flattenTask(row: RawSupabaseTask): Task {
  const { members, clients, ...rest } = row;
  return {
    ...rest,
    member_name: members?.name,
    member_avatar: members?.avatar_url,
    member_is_active: members?.is_active,
    member_is_admin: members?.is_admin ?? 0,
    client_name: clients?.name ?? null,
    client_code: clients?.code ?? null,
    client_color: clients?.color ?? null,
  };
}

function parseOptNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

const SB_TASK_SELECT =
  '*, members:member_id(name, is_active, is_admin), clients:client_id(name, code, color)';

const CACHE_TTL_MS = 2 * 60 * 1000; // 2 menit
let membersCache: { data: Member[]; ts: number } | null = null;
let membersInFlight: Promise<Member[]> | null = null;
let clientsCache: { data: Client[]; ts: number } | null = null;
let clientsInFlight: Promise<Client[]> | null = null;

function invalidateMembersCache() {
  membersCache = null;
  membersInFlight = null;
}

function invalidateClientsCache() {
  clientsCache = null;
  clientsInFlight = null;
}

async function fetchAllMembersSupabase(): Promise<Member[]> {
  if (membersCache && Date.now() - membersCache.ts < CACHE_TTL_MS) {
    return membersCache.data;
  }
  if (membersInFlight) {
    return membersInFlight;
  }
  membersInFlight = (async () => {
    const { data, error } = await supabase!
      .from('members')
      .select('*')
      .order('is_active', { ascending: false })
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    const list = (data || []) as Member[];
    membersCache = { data: list, ts: Date.now() };
    return list;
  })().finally(() => {
    membersInFlight = null;
  });
  return membersInFlight;
}

const supabaseApi = {
  async getMembers(activeOnly = false, excludeAdmin = false): Promise<Member[]> {
    let list = await fetchAllMembersSupabase();
    if (activeOnly) {
      list = list.filter((m) => m.is_active === 1);
    }
    if (excludeAdmin) {
      list = list.filter((m) => Number(m.is_admin ?? 0) !== 1);
    }
    return list;
  },

  async createMember(payload: Partial<Member>): Promise<Member> {
    const cleanName = (payload.name || '').trim();
    if (!cleanName) throw new Error('Nama member wajib diisi');
    const cleanColor = payload.color || '#3B82F6';
    const finalAvatar = (payload.avatar_url || '').trim() || makeDefaultAvatar(cleanName, cleanColor);
    const { data, error } = await supabase!
      .from('members')
      .insert({
        name: cleanName,
        role: (payload.role || '').trim(),
        avatar_url: finalAvatar,
        color: cleanColor,
        is_active: payload.is_active === undefined ? 1 : payload.is_active ? 1 : 0,
        created_at: new Date().toISOString(),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    invalidateMembersCache();
    return data as Member;
  },

  async updateMember(id: number, payload: Partial<Member>): Promise<Member> {
    const { data: existing, error: findErr } = await supabase!
      .from('members')
      .select('*')
      .eq('id', id)
      .single();
    if (findErr || !existing) throw new Error('Member tidak ditemukan');

    const nextName = payload.name !== undefined ? payload.name.trim() : existing.name;
    if (!nextName) throw new Error('Nama member tidak boleh kosong');
    const nextColor = payload.color !== undefined ? payload.color : existing.color;
    const nextAvatar =
      payload.avatar_url !== undefined
        ? payload.avatar_url.trim() || makeDefaultAvatar(nextName, nextColor)
        : existing.avatar_url;

    const { data, error } = await supabase!
      .from('members')
      .update({
        name: nextName,
        role: payload.role !== undefined ? payload.role.trim() : existing.role,
        avatar_url: nextAvatar,
        color: nextColor,
        is_active:
          payload.is_active !== undefined ? (payload.is_active ? 1 : 0) : existing.is_active,
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    invalidateMembersCache();
    return data as Member;
  },

  async deleteMember(id: number): Promise<{ deleted: boolean }> {
    const { error } = await supabase!.from('members').delete().eq('id', id);
    if (error) throw new Error(error.message);
    invalidateMembersCache();
    return { deleted: true };
  },

  async getClients(): Promise<Client[]> {
    if (clientsCache && Date.now() - clientsCache.ts < CACHE_TTL_MS) {
      return clientsCache.data;
    }
    if (clientsInFlight) {
      return clientsInFlight;
    }
    clientsInFlight = (async () => {
      const [{ data: clients, error: cErr }, { data: taskRefs, error: tErr }] = await Promise.all([
        supabase!.from('clients').select('*').order('name', { ascending: true }),
        supabase!.from('tasks').select('client_id'),
      ]);
      if (cErr) throw new Error(cErr.message);
      if (tErr) throw new Error(tErr.message);

      const counts = new Map<number, number>();
      for (const r of taskRefs || []) {
        if (r.client_id) counts.set(r.client_id, (counts.get(r.client_id) || 0) + 1);
      }
      const list = ((clients || []) as Client[]).map((c) => ({
        ...c,
        task_count: counts.get(c.id) || 0,
      }));
      clientsCache = { data: list, ts: Date.now() };
      return list;
    })().finally(() => {
      clientsInFlight = null;
    });
    return clientsInFlight;
  },

  async createClient(payload: Partial<Client>): Promise<Client> {
    const cleanName = (payload.name || '').trim();
    if (!cleanName) throw new Error('Nama client wajib diisi');
    const cleanCode = (payload.code || cleanName.slice(0, 6).toUpperCase()).trim();
    const { data, error } = await supabase!
      .from('clients')
      .insert({
        name: cleanName,
        code: cleanCode,
        color: payload.color || '#6366F1',
        description: (payload.description || '').trim(),
        created_at: new Date().toISOString(),
      })
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') throw new Error('Nama client sudah ada');
      throw new Error(error.message);
    }
    invalidateClientsCache();
    return { ...(data as Client), task_count: 0 };
  },

  async updateClient(id: number, payload: Partial<Client>): Promise<Client> {
    const { data: existing, error: findErr } = await supabase!
      .from('clients')
      .select('*')
      .eq('id', id)
      .single();
    if (findErr || !existing) throw new Error('Client tidak ditemukan');

    const nextName = payload.name !== undefined ? payload.name.trim() : existing.name;
    if (!nextName) throw new Error('Nama client tidak boleh kosong');

    const { data, error } = await supabase!
      .from('clients')
      .update({
        name: nextName,
        code: payload.code !== undefined ? payload.code.trim() : existing.code,
        color: payload.color !== undefined ? payload.color : existing.color,
        description:
          payload.description !== undefined ? payload.description.trim() : existing.description,
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') throw new Error('Nama client sudah digunakan');
      throw new Error(error.message);
    }
    invalidateClientsCache();
    return data as Client;
  },

  async deleteClient(id: number): Promise<{ deleted: boolean }> {
    const { error } = await supabase!.from('clients').delete().eq('id', id);
    if (error) throw new Error(error.message);
    invalidateClientsCache();
    return { deleted: true };
  },

  async getTasks(params?: {
    start?: string;
    end?: string;
    memberId?: number;
    clientId?: number;
    activeMembersOnly?: boolean;
    excludeAdmin?: boolean;
  }): Promise<Task[]> {
    let q = supabase!.from('tasks').select(SB_TASK_SELECT);
    if (params?.start && params?.end) {
      q = q.lte('start_date', params.end).gte('end_date', params.start);
    } else if (params?.start) {
      q = q.gte('end_date', params.start);
    } else if (params?.end) {
      q = q.lte('start_date', params.end);
    }
    if (params?.memberId) q = q.eq('member_id', params.memberId);
    if (params?.clientId) q = q.eq('client_id', params.clientId);
    q = q.order('start_date', { ascending: true }).order('id', { ascending: false });

    const { data, error } = await q;
    if (error) throw new Error(error.message);

    let list = ((data || []) as unknown as RawSupabaseTask[]).map(flattenTask);
    if (params?.activeMembersOnly) {
      list = list.filter((t) => t.member_is_active === 1);
    }
    if (params?.excludeAdmin) {
      list = list.filter((t) => Number(t.member_is_admin ?? 0) !== 1);
    }
    return list;
  },

  async createTask(payload: Partial<Task> & { clicked_date?: string }): Promise<Task> {
    if (!payload.member_id) throw new Error('Member wajib dipilih');
    const title = (payload.title || '').trim();
    if (!title) throw new Error('Judul task wajib diisi');

    const { start_date, end_date, has_target_range } = resolveDates(payload);
    const include_weekend =
      payload.include_weekend !== undefined
        ? payload.include_weekend
          ? 1
          : 0
        : start_date === end_date && isWeekend(start_date)
        ? 1
        : 0;
    const now = new Date().toISOString();

    const { data, error } = await supabase!
      .from('tasks')
      .insert({
        member_id: payload.member_id,
        client_id: payload.client_id ?? null,
        title,
        description: (payload.description || '').trim(),
        status: payload.status || 'In Progress',
        priority: payload.priority || 'Medium',
        start_date,
        end_date,
        has_target_range,
        include_weekend,
        target_value: parseOptNum(payload.target_value),
        progress_value: parseOptNum(payload.progress_value),
        plan_mandays: parseOptNum(payload.plan_mandays),
        effort_mandays: parseOptNum(payload.effort_mandays),
        created_at: now,
        updated_at: now,
      })
      .select(SB_TASK_SELECT)
      .single();
    if (error) throw new Error(error.message);
    invalidateClientsCache();
    return flattenTask(data as unknown as RawSupabaseTask);
  },

  async bulkCreateTasks(payload: {
    member_id: number;
    items: Array<{
      title: string;
      client_code: string;
      start_date: string;
      end_date: string;
    }>;
  }): Promise<{ inserted: number; skipped: number; errors: string[] }> {
    if (!payload.member_id) throw new Error('Team member wajib dipilih');
    if (!payload.items.length) throw new Error('Tidak ada data task untuk diupload');

    const { data: clients, error: cErr } = await supabase!.from('clients').select('id, name, code');
    if (cErr) throw new Error(cErr.message);

    const lookup = new Map<string, number>();
    for (const c of clients || []) {
      if (c.code) lookup.set(String(c.code).trim().toUpperCase(), c.id);
      if (c.name) lookup.set(String(c.name).trim().toUpperCase(), c.id);
    }

    const now = new Date().toISOString();
    const toInsert: Array<Record<string, unknown>> = [];
    let skipped = 0;
    const errors: string[] = [];

    payload.items.forEach((item, idx) => {
      const title = (item.title || '').trim();
      const rawStart = (item.start_date || '').trim();
      const rawEnd = (item.end_date || '').trim();
      const rawCode = (item.client_code || '').trim();
      if (!title || !rawStart) {
        skipped++;
        errors.push(`Baris ${idx + 1}: task dan tanggal start wajib diisi`);
        return;
      }
      const startDate = rawEnd && rawEnd < rawStart ? rawEnd : rawStart;
      const endDate = rawEnd ? (rawEnd < rawStart ? rawStart : rawEnd) : rawStart;
      const hasRange = rawEnd ? 1 : 0;
      const includeWeekend = startDate === endDate && isWeekend(startDate) ? 1 : 0;
      const clientId = rawCode ? lookup.get(rawCode.toUpperCase()) ?? null : null;

      toInsert.push({
        member_id: payload.member_id,
        client_id: clientId,
        title,
        description: '',
        status: 'In Progress',
        priority: 'Medium',
        start_date: startDate,
        end_date: endDate,
        has_target_range: hasRange,
        include_weekend: includeWeekend,
        created_at: now,
        updated_at: now,
      });
    });

    if (toInsert.length > 0) {
      const { error } = await supabase!.from('tasks').insert(toInsert);
      if (error) throw new Error(error.message);
      invalidateClientsCache();
    }
    return { inserted: toInsert.length, skipped, errors };
  },

  async updateTask(
    id: number,
    payload: Partial<Task> & { clicked_date?: string }
  ): Promise<Task> {
    const { data: existing, error: findErr } = await supabase!
      .from('tasks')
      .select('*')
      .eq('id', id)
      .single();
    if (findErr || !existing) throw new Error('Task tidak ditemukan');

    const title = payload.title !== undefined ? payload.title.trim() : existing.title;
    if (!title) throw new Error('Judul task tidak boleh kosong');

    let start_date = existing.start_date;
    let end_date = existing.end_date;
    let has_target_range = existing.has_target_range;
    if (payload.start_date !== undefined || payload.end_date !== undefined) {
      const resolved = resolveDates(payload, existing.start_date);
      start_date = resolved.start_date;
      end_date = resolved.end_date;
      has_target_range = resolved.has_target_range;
    }

    const { data, error } = await supabase!
      .from('tasks')
      .update({
        member_id: payload.member_id ?? existing.member_id,
        client_id: payload.client_id !== undefined ? payload.client_id : existing.client_id,
        title,
        description:
          payload.description !== undefined ? payload.description.trim() : existing.description,
        status: payload.status ?? existing.status,
        priority: payload.priority ?? existing.priority,
        start_date,
        end_date,
        has_target_range,
        include_weekend:
          payload.include_weekend !== undefined
            ? payload.include_weekend
              ? 1
              : 0
            : existing.include_weekend ?? 0,
        target_value:
          payload.target_value !== undefined
            ? parseOptNum(payload.target_value)
            : existing.target_value ?? null,
        progress_value:
          payload.progress_value !== undefined
            ? parseOptNum(payload.progress_value)
            : existing.progress_value ?? null,
        plan_mandays:
          payload.plan_mandays !== undefined
            ? parseOptNum(payload.plan_mandays)
            : existing.plan_mandays ?? null,
        effort_mandays:
          payload.effort_mandays !== undefined
            ? parseOptNum(payload.effort_mandays)
            : existing.effort_mandays ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select(SB_TASK_SELECT)
      .single();
    if (error) throw new Error(error.message);
    invalidateClientsCache();
    return flattenTask(data as unknown as RawSupabaseTask);
  },

  async deleteTask(id: number): Promise<{ deleted: boolean }> {
    const { error } = await supabase!.from('tasks').delete().eq('id', id);
    if (error) throw new Error(error.message);
    invalidateClientsCache();
    return { deleted: true };
  },

  async getMonthlyDashboard(
    year: number,
    month: number,
    today: string,
    excludeAdmin = false
  ): Promise<MonthlyDashboardData> {
    const monthStr = String(month).padStart(2, '0');
    const monthStart = `${year}-${monthStr}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const monthEnd = `${year}-${monthStr}-${String(lastDay).padStart(2, '0')}`;

    const todayInMonth = today >= monthStart && today <= monthEnd;
    const [members, monthTasks, separateTodayTasks] = await Promise.all([
      supabaseApi.getMembers(true, excludeAdmin),
      supabaseApi.getTasks({
        start: monthStart,
        end: monthEnd,
        activeMembersOnly: true,
        excludeAdmin,
      }),
      todayInMonth
        ? Promise.resolve<Task[] | null>(null)
        : supabaseApi.getTasks({
            start: today,
            end: today,
            activeMembersOnly: true,
            excludeAdmin,
          }),
    ]);

    const rawTodayTasks = todayInMonth
      ? monthTasks.filter((t) => t.start_date <= today && t.end_date >= today)
      : separateTodayTasks || [];

    const todayWeekend = isWeekend(today);
    const todayTasks = todayWeekend
      ? rawTodayTasks.filter((t) => t.include_weekend === 1)
      : rawTodayTasks;

    return { year, month, today, monthStart, monthEnd, members, todayTasks, monthTasks };
  },

  async getYearlyDashboard(year: number, excludeAdmin = false): Promise<YearlyDashboardData> {
    const [members, tasks] = await Promise.all([
      supabaseApi.getMembers(true, excludeAdmin),
      supabaseApi.getTasks({
        start: `${year}-01-01`,
        end: `${year}-12-31`,
        activeMembersOnly: true,
        excludeAdmin,
      }),
    ]);
    tasks.sort((a, b) => b.start_date.localeCompare(a.start_date) || b.id - a.id);
    return { year, members, tasks };
  },
};

const localApi = {
  getMembers: (activeOnly = false, excludeAdmin = false) => {
    const q = new URLSearchParams();
    if (activeOnly) q.set('activeOnly', 'true');
    if (excludeAdmin) q.set('excludeAdmin', 'true');
    const qs = q.toString();
    return request<Member[]>(`/api/members${qs ? `?${qs}` : ''}`);
  },
  createMember: (data: Partial<Member>) =>
    request<Member>('/api/members', { method: 'POST', body: JSON.stringify(data) }),
  updateMember: (id: number, data: Partial<Member>) =>
    request<Member>(`/api/members/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMember: (id: number) =>
    request<{ deleted: boolean }>(`/api/members/${id}`, { method: 'DELETE' }),

  getClients: () => request<Client[]>('/api/clients'),
  createClient: (data: Partial<Client>) =>
    request<Client>('/api/clients', { method: 'POST', body: JSON.stringify(data) }),
  updateClient: (id: number, data: Partial<Client>) =>
    request<Client>(`/api/clients/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteClient: (id: number) =>
    request<{ deleted: boolean }>(`/api/clients/${id}`, { method: 'DELETE' }),

  getTasks: (params?: {
    start?: string;
    end?: string;
    memberId?: number;
    clientId?: number;
    activeMembersOnly?: boolean;
    excludeAdmin?: boolean;
  }) => {
    const q = new URLSearchParams();
    if (params?.start) q.set('start', params.start);
    if (params?.end) q.set('end', params.end);
    if (params?.memberId) q.set('memberId', String(params.memberId));
    if (params?.clientId) q.set('clientId', String(params.clientId));
    if (params?.activeMembersOnly) q.set('activeMembersOnly', 'true');
    if (params?.excludeAdmin) q.set('excludeAdmin', 'true');
    const qs = q.toString();
    return request<Task[]>(`/api/tasks${qs ? `?${qs}` : ''}`);
  },
  createTask: (data: Partial<Task> & { clicked_date?: string }) =>
    request<Task>('/api/tasks', { method: 'POST', body: JSON.stringify(data) }),
  bulkCreateTasks: (payload: {
    member_id: number;
    items: Array<{
      title: string;
      client_code: string;
      start_date: string;
      end_date: string;
    }>;
  }) =>
    request<{ inserted: number; skipped: number; errors: string[] }>('/api/tasks/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTask: (id: number, data: Partial<Task> & { clicked_date?: string }) =>
    request<Task>(`/api/tasks/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTask: (id: number) =>
    request<{ deleted: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  getMonthlyDashboard: (year: number, month: number, today: string, excludeAdmin = false) =>
    request<MonthlyDashboardData>(
      `/api/dashboard/monthly?year=${year}&month=${month}&today=${encodeURIComponent(today)}${
        excludeAdmin ? '&excludeAdmin=true' : ''
      }`
    ),
  getYearlyDashboard: (year: number, excludeAdmin = false) =>
    request<YearlyDashboardData>(
      `/api/dashboard/yearly?year=${year}${excludeAdmin ? '&excludeAdmin=true' : ''}`
    ),
};

export const api = isSupabaseEnabled ? supabaseApi : localApi;
