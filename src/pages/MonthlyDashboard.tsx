import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CalendarCheck,
  Users,
  CheckCircle2,
  ListTodo,
  Plus,
  Filter,
} from 'lucide-react';
import { api } from '../api';
import type { Client, Member, MonthlyDashboardData, Task } from '../types';
import { MONTHS_ID, formatReadableDate, getTodayYMD, isWeekend } from '../utils/date';
import { formatNum, getTaskProgress, isTaskOverdue } from '../utils/progress';
import { Avatar } from '../components/Avatar';
import { TaskModal, StatusIcon, statusBadgeClass } from '../components/TaskModal';

interface MonthlyDashboardProps {
  clients: Client[];
  isAdmin: boolean;
}

export const MonthlyDashboard: React.FC<MonthlyDashboardProps> = ({ clients, isAdmin }) => {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [clientFilter, setClientFilter] = useState<string>('');
  const [data, setData] = useState<MonthlyDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const [modalState, setModalState] = useState<{
    open: boolean;
    member: Member | null;
    date: string;
    tasksOnDate: Task[];
  }>({ open: false, member: null, date: getTodayYMD(), tasksOnDate: [] });

  const today = getTodayYMD();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMonthlyDashboard(year, month, today, !isAdmin);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [year, month, today, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePrevMonth = () => {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const openMemberDateModal = (member: Member, dateYmd: string) => {
    const allTasks = data?.monthTasks || [];
    const weekend = isWeekend(dateYmd);
    // Include tasks active on dateYmd (could also be todayTasks if viewing another month)
    const pool = dateYmd === today ? [...(data?.todayTasks || []), ...allTasks] : allTasks;
    const unique = new Map<number, Task>();
    for (const t of pool) {
      if (
        t.member_id === member.id &&
        t.start_date <= dateYmd &&
        t.end_date >= dateYmd &&
        (!weekend || t.include_weekend === 1)
      ) {
        unique.set(t.id, t);
      }
    }
    setModalState({
      open: true,
      member,
      date: dateYmd,
      tasksOnDate: Array.from(unique.values()),
    });
  };

  const filterTask = (t: Task) => {
    if (!clientFilter) return true;
    return String(t.client_id || '') === clientFilter;
  };

  const filteredTodayTasks = (data?.todayTasks || []).filter(filterTask);
  const filteredMonthTasks = (data?.monthTasks || []).filter(filterTask);
  const doneCount = filteredMonthTasks.filter((t) => t.status === 'Done').length;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard Bulanan</h1>
          <p className="text-sm text-slate-500">
            Pantau task hari ini dan progres pekerjaan tim sepanjang bulan {MONTHS_ID[month - 1]} {year}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 shadow-2xs">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="text-sm bg-transparent focus:outline-none text-slate-700"
            >
              <option value="">Semua Client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center bg-white border border-slate-200 rounded-xl p-1 shadow-2xs">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-sm font-semibold text-slate-800 min-w-[130px] text-center">
              {MONTHS_ID[month - 1]} {year}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Member Aktif</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{data?.members.length ?? 0}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Tampil di dashboard & kalender</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Task Hari Ini</span>
            <CalendarCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{filteredTodayTasks.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{formatReadableDate(today)}</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Task Bulan Ini</span>
            <ListTodo className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{filteredMonthTasks.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {MONTHS_ID[month - 1]} {year}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Selesai Bulan Ini</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">{doneCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {filteredMonthTasks.length > 0
              ? `${Math.round((doneCount / filteredMonthTasks.length) * 100)}% selesai`
              : 'Belum ada task'}
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="text-center py-12 text-slate-500 text-sm">Memuat data dashboard...</div>
      ) : (
        <>
          {/* Section 1: Task Hari Ini per Member */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                  Task Hari Ini ({formatReadableDate(today)})
                </h2>
                <p className="text-xs text-slate-500">
                  Daftar pekerjaan yang sedang berjalan hari ini untuk setiap team member aktif
                </p>
              </div>
            </div>

            {data?.members.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                Tidak ada team member aktif. Aktifkan atau tambahkan member di menu Team Members.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {data?.members.map((member) => {
                  const memberToday = filteredTodayTasks.filter((t) => t.member_id === member.id);
                  return (
                    <div
                      key={member.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            src={member.avatar_url}
                            name={member.name}
                            color={member.color}
                            size="md"
                          />
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-900 truncate">{member.name}</h3>
                            <p className="text-xs text-slate-500 truncate">{member.role || 'Team Member'}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openMemberDateModal(member, today)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-xs font-medium text-slate-700 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Task
                        </button>
                      </div>

                      <div className="pt-3 space-y-2 flex-1">
                        {memberToday.length === 0 ? (
                          <p className="text-xs text-slate-400 italic py-3 text-center">
                            Tidak ada task terjadwal hari ini
                          </p>
                        ) : (
                          memberToday.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => openMemberDateModal(member, today)}
                              className="w-full text-left p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-blue-50/50 hover:border-blue-200 transition-colors"
                            >
                              <div className="flex items-start gap-2">
                                <StatusIcon status={t.status} />
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold text-slate-800 line-clamp-2">
                                    {t.title}
                                  </div>
                                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                    {t.client_name && (
                                      <span
                                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                                        style={{ backgroundColor: t.client_color || '#6366F1' }}
                                      >
                                        {t.client_code || t.client_name}
                                      </span>
                                    )}
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${statusBadgeClass(
                                        t.status
                                      )}`}
                                    >
                                      {t.status}
                                    </span>
                                    {t.start_date !== t.end_date && (
                                      <span className="text-[10px] text-slate-400">
                                        s/d {formatReadableDate(t.end_date)}
                                      </span>
                                    )}
                                    {t.plan_mandays !== null && t.plan_mandays !== undefined && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                                        Plan {formatNum(Number(t.plan_mandays))} MD
                                      </span>
                                    )}
                                    {t.effort_mandays !== null && t.effort_mandays !== undefined && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-50 text-teal-700 border border-teal-200">
                                        Effort {formatNum(Number(t.effort_mandays))} MD
                                      </span>
                                    )}
                                  </div>
                                  {(() => {
                                    const prog = getTaskProgress(t);
                                    if (!prog) return null;
                                    return (
                                      <div className="mt-2">
                                        <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                          <span className="text-slate-500">
                                            Target: {formatNum(prog.progress)} / {formatNum(prog.target)}
                                          </span>
                                          <span
                                            className={
                                              prog.percent >= 100
                                                ? 'text-emerald-600'
                                                : 'text-blue-600'
                                            }
                                          >
                                            {prog.percent}%
                                          </span>
                                        </div>
                                        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                          <div
                                            className={`h-full rounded-full ${
                                              prog.percent >= 100
                                                ? 'bg-emerald-500'
                                                : 'bg-blue-600'
                                            }`}
                                            style={{ width: `${prog.barPercent}%` }}
                                          />
                                        </div>
                                      </div>
                                    );
                                  })()}
                                </div>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 2: Pekerjaan Bulan Ini per Team Member */}
          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Rekap Pekerjaan Bulan {MONTHS_ID[month - 1]} {year}
              </h2>
              <p className="text-xs text-slate-500">
                Semua task setiap member yang aktif di bulan ini
              </p>
            </div>

            <div className="space-y-4">
              {data?.members.map((member) => {
                const memberMonth = filteredMonthTasks.filter((t) => t.member_id === member.id);
                const memberDone = memberMonth.filter((t) => t.status === 'Done').length;
                const memberOverdue = memberMonth.filter((t) => isTaskOverdue(t, today)).length;
                const totalPlanMd = memberMonth.reduce(
                  (sum, t) => sum + (t.plan_mandays != null ? Number(t.plan_mandays) : 0),
                  0
                );
                const totalEffortMd = memberMonth.reduce(
                  (sum, t) => sum + (t.effort_mandays != null ? Number(t.effort_mandays) : 0),
                  0
                );
                return (
                  <div
                    key={member.id}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs"
                  >
                    <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-3">
                        <Avatar
                          src={member.avatar_url}
                          name={member.name}
                          color={member.color}
                          size="md"
                        />
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{member.name}</h3>
                          <p className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                            <span>
                              {memberMonth.length} task bulan ini • {memberDone} selesai
                            </span>
                            {memberOverdue > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 border border-rose-200">
                                {memberOverdue} lewat deadline
                              </span>
                            )}
                            {(totalPlanMd > 0 || totalEffortMd > 0) && (
                              <span className="text-slate-600 font-medium">
                                • Plan {formatNum(totalPlanMd)} MD / Effort {formatNum(totalEffortMd)} MD
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openMemberDateModal(member, today)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 hover:text-blue-600 text-xs font-medium text-slate-700"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Task
                      </button>
                    </div>

                    {memberMonth.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        Belum ada task untuk {member.name} pada bulan {MONTHS_ID[month - 1]} {year}.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {memberMonth.map((t) => {
                          const overdue = isTaskOverdue(t, today);
                          return (
                            <div
                              key={t.id}
                              onClick={() => openMemberDateModal(member, t.start_date)}
                              className={`px-5 py-3 cursor-pointer flex items-center justify-between gap-4 transition-colors ${
                                overdue
                                  ? 'bg-rose-50 hover:bg-rose-100/80 border-l-4 border-l-rose-400'
                                  : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                <div className="mt-0.5">
                                  <StatusIcon status={t.status} />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-slate-900 truncate flex items-center gap-2">
                                    <span className="truncate">{t.title}</span>
                                    {overdue && (
                                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                                        Terlambat
                                      </span>
                                    )}
                                  </div>
                                  {t.description && (
                                    <div className="text-xs text-slate-500 truncate">{t.description}</div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0 flex-wrap justify-end">
                                {(t.plan_mandays !== null && t.plan_mandays !== undefined) ||
                                (t.effort_mandays !== null && t.effort_mandays !== undefined) ? (
                                  <div className="flex items-center gap-1">
                                    {t.plan_mandays !== null && t.plan_mandays !== undefined && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                                        Plan {formatNum(Number(t.plan_mandays))} MD
                                      </span>
                                    )}
                                    {t.effort_mandays !== null && t.effort_mandays !== undefined && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-50 text-teal-700 border border-teal-200">
                                        Effort {formatNum(Number(t.effort_mandays))} MD
                                      </span>
                                    )}
                                  </div>
                                ) : null}
                                {(() => {
                                  const prog = getTaskProgress(t);
                                  if (!prog) return null;
                                  return (
                                    <div
                                      className="w-28 sm:w-32"
                                      title={`Progress ${formatNum(prog.progress)} dari target ${formatNum(prog.target)} (${prog.percent}%)`}
                                    >
                                      <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                        <span className="text-slate-500">
                                          {formatNum(prog.progress)}/{formatNum(prog.target)}
                                        </span>
                                        <span
                                          className={
                                            prog.percent >= 100
                                              ? 'text-emerald-600'
                                              : 'text-blue-600'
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
                                {t.client_name && (
                                  <span
                                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-white"
                                    style={{ backgroundColor: t.client_color || '#6366F1' }}
                                  >
                                    {t.client_code || t.client_name}
                                  </span>
                                )}
                                <span className={`text-xs ${overdue ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>
                                  {t.start_date === t.end_date
                                    ? formatReadableDate(t.start_date)
                                    : `${formatReadableDate(t.start_date)} – ${formatReadableDate(t.end_date)}`}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${statusBadgeClass(
                                    t.status
                                  )}`}
                                >
                                  {t.status}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      <TaskModal
        open={modalState.open}
        member={modalState.member}
        date={modalState.date}
        tasksOnDate={modalState.tasksOnDate}
        clients={clients}
        onClose={() => setModalState((s) => ({ ...s, open: false }))}
        onChanged={async () => {
          await loadData();
          if (modalState.member) {
            const updated = await api.getTasks({
              start: modalState.date,
              end: modalState.date,
              memberId: modalState.member.id,
              excludeAdmin: !isAdmin,
            });
            const weekend = isWeekend(modalState.date);
            setModalState((s) => ({
              ...s,
              tasksOnDate: updated.filter((t) => !weekend || t.include_weekend === 1),
            }));
          }
        }}
      />
    </div>
  );
};
