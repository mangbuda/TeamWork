import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Search,
  Users,
} from 'lucide-react';
import { api } from '../api';
import type { Client, YearlyDashboardData } from '../types';
import { MONTHS_SHORT_ID, MONTHS_ID, formatReadableDate, getTodayYMD } from '../utils/date';
import { formatNum, getTaskProgress, isTaskOverdue } from '../utils/progress';
import { Avatar } from '../components/Avatar';
import { StatusIcon, statusBadgeClass } from '../components/TaskModal';

interface YearlyDashboardProps {
  clients: Client[];
  isAdmin: boolean;
}

export const YearlyDashboard: React.FC<YearlyDashboardProps> = ({ clients, isAdmin }) => {
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState<YearlyDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState('');
  const [selectedMember, setSelectedMember] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getYearlyDashboard(year, !isAdmin);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [year, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredTasks = useMemo(() => {
    if (!data) return [];
    return data.tasks.filter((t) => {
      if (selectedClient && String(t.client_id || '') !== selectedClient) return false;
      if (selectedMember && String(t.member_id) !== selectedMember) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${t.title} ${t.description} ${t.client_name || ''} ${t.member_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, selectedClient, selectedMember, search]);

  const monthlyStats = useMemo(() => {
    const counts = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      label: MONTHS_SHORT_ID[idx],
      total: 0,
      done: 0,
    }));
    for (const t of filteredTasks) {
      const startM = Math.max(1, Number(t.start_date.slice(0, 4)) < year ? 1 : Number(t.start_date.slice(5, 7)));
      const endM = Math.min(12, Number(t.end_date.slice(0, 4)) > year ? 12 : Number(t.end_date.slice(5, 7)));
      for (let m = startM; m <= endM; m++) {
        counts[m - 1].total += 1;
        if (t.status === 'Done') counts[m - 1].done += 1;
      }
    }
    return counts;
  }, [filteredTasks, year]);

  const maxMonthly = Math.max(1, ...monthlyStats.map((m) => m.total));

  const clientBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; color: string; count: number; done: number }>();
    for (const t of filteredTasks) {
      const key = t.client_name || 'Tanpa Client';
      const cur = map.get(key) || {
        name: key,
        color: t.client_color || '#64748B',
        count: 0,
        done: 0,
      };
      cur.count += 1;
      if (t.status === 'Done') cur.done += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filteredTasks]);

  const memberById = useMemo(() => {
    const map = new Map<number, { avatar_url: string; color: string }>();
    for (const m of data?.members || []) {
      map.set(m.id, { avatar_url: m.avatar_url, color: m.color });
    }
    return map;
  }, [data]);

  const doneTotal = filteredTasks.filter((t) => t.status === 'Done').length;
  const today = getTodayYMD();
  const overdueTotal = filteredTasks.filter((t) => isTaskOverdue(t, today)).length;
  const totalPlanMd = filteredTasks.reduce(
    (sum, t) => sum + (t.plan_mandays != null ? Number(t.plan_mandays) : 0),
    0
  );
  const totalEffortMd = filteredTasks.reduce(
    (sum, t) => sum + (t.effort_mandays != null ? Number(t.effort_mandays) : 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard Tahunan {year}</h1>
          <p className="text-sm text-slate-500">
            Ringkasan seluruh aktivitas & pencapaian tim sepanjang tahun {year}
          </p>
        </div>

        <div className="flex items-center bg-white border border-slate-200 rounded-xl p-1 shadow-2xs self-start">
          <button
            type="button"
            onClick={() => setYear((y) => y - 1)}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-4 text-sm font-bold text-slate-800">{year}</span>
          <button
            type="button"
            onClick={() => setYear((y) => y + 1)}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Task {year}</span>
            <BarChart3 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{filteredTasks.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Tercatat di tahun ini</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Task Selesai</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">{doneTotal}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {filteredTasks.length > 0
              ? `${Math.round((doneTotal / filteredTasks.length) * 100)}% completion rate`
              : '0%'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Client Ditangani</span>
            <Briefcase className="w-4 h-4 text-purple-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{clientBreakdown.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Client aktif tahun {year}</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Member Aktif</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{data?.members.length ?? 0}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Kontributor aktif</div>
        </div>
      </div>

      {/* Monthly Bar Chart + Client Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <h2 className="text-base font-bold text-slate-900 mb-1">Aktivitas Bulanan ({year})</h2>
          <p className="text-xs text-slate-500 mb-5">Jumlah task per bulan dari Januari hingga Desember</p>

          <div className="grid grid-cols-12 gap-2 items-end h-48 pt-4">
            {monthlyStats.map((m) => {
              const heightPct = Math.round((m.total / maxMonthly) * 100);
              const donePct = m.total > 0 ? Math.round((m.done / m.total) * 100) : 0;
              return (
                <div key={m.month} className="flex flex-col items-center h-full justify-end group">
                  <div className="text-[11px] font-semibold text-slate-600 mb-1">
                    {m.total > 0 ? m.total : ''}
                  </div>
                  <div
                    className="w-full max-w-[34px] rounded-t-lg bg-blue-100 relative overflow-hidden transition-all group-hover:bg-blue-200"
                    style={{ height: `${Math.max(m.total > 0 ? 10 : 3, heightPct)}%` }}
                    title={`${MONTHS_ID[m.month - 1]}: ${m.total} task (${m.done} selesai)`}
                  >
                    <div
                      className="absolute bottom-0 left-0 right-0 bg-blue-600 transition-all"
                      style={{ height: `${donePct}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 mt-2">{m.label}</div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-4 mt-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-blue-600 inline-block" /> Selesai (Done)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-blue-100 inline-block" /> Belum Selesai
            </span>
          </div>
        </div>

        {/* Client & Member Breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900 mb-3">Distribusi per Client</h2>
            {clientBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada data.</p>
            ) : (
              <div className="space-y-2.5">
                {clientBreakdown.map((c) => {
                  const pct = Math.round((c.count / Math.max(1, filteredTasks.length)) * 100);
                  return (
                    <div key={c.name}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-slate-700">{c.name}</span>
                        <span className="text-slate-500">
                          {c.count} task ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: c.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 mb-2.5">Kontribusi Member Aktif</h3>
            <div className="space-y-2">
              {data?.members.map((m) => {
                const count = filteredTasks.filter((t) => t.member_id === m.id).length;
                return (
                  <div key={m.id} className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={m.avatar_url} name={m.name} color={m.color} size="sm" />
                      <span className="text-xs font-medium text-slate-700 truncate">{m.name}</span>
                    </div>
                    <span className="text-xs font-semibold text-slate-900">{count} task</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Full Yearly Task Log */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
              <span>Log Pekerjaan Tahun {year} ({filteredTasks.length})</span>
              {overdueTotal > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700 border border-rose-200">
                  {overdueTotal} lewat deadline
                </span>
              )}
              {(totalPlanMd > 0 || totalEffortMd > 0) && (
                <span className="text-xs font-medium text-slate-500">
                  • Plan {formatNum(totalPlanMd)} MD / Effort {formatNum(totalEffortMd)} MD
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500">Daftar lengkap aktivitas tim selama setahun</p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari task..."
                className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={selectedMember}
              onChange={(e) => setSelectedMember(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Semua Member</option>
              {data?.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>

            <select
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Semua Client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && !data ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat data...</div>
        ) : filteredTasks.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Tidak ada task yang sesuai filter pada tahun {year}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Client</th>
                  <th className="py-3 px-4">Pekerjaan</th>
                  <th className="py-3 px-4">Mandays (Plan / Effort)</th>
                  <th className="py-3 px-4">Target / Progress</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTasks.map((t) => {
                  const overdue = isTaskOverdue(t, today);
                  return (
                    <tr
                      key={t.id}
                      className={
                        overdue
                          ? 'bg-rose-50 hover:bg-rose-100/75'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td
                        className={`py-3 px-4 whitespace-nowrap text-xs ${
                          overdue ? 'text-rose-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        <div>
                          {t.start_date === t.end_date
                            ? formatReadableDate(t.start_date)
                            : `${formatReadableDate(t.start_date)} → ${formatReadableDate(t.end_date)}`}
                        </div>
                        {overdue && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 border border-rose-200">
                            Terlambat
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Avatar
                            src={memberById.get(t.member_id)?.avatar_url || t.member_avatar}
                            name={t.member_name || 'TM'}
                            color={memberById.get(t.member_id)?.color}
                            size="sm"
                          />
                          <span className="text-xs font-medium text-slate-800">{t.member_name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {t.client_name ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-white"
                            style={{ backgroundColor: t.client_color || '#6366F1' }}
                          >
                            {t.client_code || t.client_name}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 text-xs sm:text-sm">{t.title}</div>
                        {t.description && (
                          <div className="text-xs text-slate-500 line-clamp-1">{t.description}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {(t.plan_mandays !== null && t.plan_mandays !== undefined) ||
                        (t.effort_mandays !== null && t.effort_mandays !== undefined) ? (
                          <div className="flex items-center gap-1 flex-wrap">
                            {t.plan_mandays !== null && t.plan_mandays !== undefined && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                                P: {formatNum(Number(t.plan_mandays))} MD
                              </span>
                            )}
                            {t.effort_mandays !== null && t.effort_mandays !== undefined && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-50 text-teal-700 border border-teal-200">
                                E: {formatNum(Number(t.effort_mandays))} MD
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {(() => {
                          const prog = getTaskProgress(t);
                          if (!prog) return <span className="text-xs text-slate-400">—</span>;
                          return (
                            <div className="w-28">
                              <div className="flex items-center justify-between text-[11px] font-semibold mb-0.5">
                                <span className="text-slate-600">
                                  {formatNum(prog.progress)}/{formatNum(prog.target)}
                                </span>
                                <span
                                  className={
                                    prog.percent >= 100 ? 'text-emerald-600' : 'text-blue-600'
                                  }
                                >
                                  {prog.percent}%
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    prog.percent >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                                  }`}
                                  style={{ width: `${prog.barPercent}%` }}
                                />
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${statusBadgeClass(
                            t.status
                          )}`}
                        >
                          <StatusIcon status={t.status} />
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
