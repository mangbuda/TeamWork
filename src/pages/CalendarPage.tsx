import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Calendar as CalendarIcon,
  Plus,
  Upload,
  Download,
} from 'lucide-react';
import { api } from '../api';
import type { Client, Member, Task } from '../types';
import {
  DAYS_SHORT_ID,
  MONTHS_ID,
  addDays,
  getDaysInRange,
  getTodayYMD,
  isWeekend,
  parseYMD,
  toYMD,
} from '../utils/date';
import { Avatar } from '../components/Avatar';
import { TaskModal } from '../components/TaskModal';
import { getTaskProgress } from '../utils/progress';

interface CalendarPageProps {
  clients: Client[];
  isAdmin: boolean;
  onOpenUpload?: () => void;
  onOpenExport?: () => void;
}

type RangeMode = 'week' | '2weeks' | 'month' | 'quarter';

const CELL_WIDTHS = [36, 52, 72, 96, 128];

export const CalendarPage: React.FC<CalendarPageProps> = ({
  clients,
  isAdmin,
  onOpenUpload,
  onOpenExport,
}) => {
  const today = getTodayYMD();
  const [rangeMode, setRangeMode] = useState<RangeMode>('month');
  const [anchorDate, setAnchorDate] = useState<string>(() => {
    const now = new Date();
    return toYMD(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [zoomIdx, setZoomIdx] = useState<number>(2); // 72px default

  const [members, setMembers] = useState<Member[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [clientFilter, setClientFilter] = useState('');

  const [modalState, setModalState] = useState<{
    open: boolean;
    member: Member | null;
    date: string;
  }>({ open: false, member: null, date: today });

  const { startDate, endDate } = useMemo(() => {
    const anchor = parseYMD(anchorDate);
    if (rangeMode === 'week') {
      const s = toYMD(anchor);
      return { startDate: s, endDate: addDays(s, 6) };
    }
    if (rangeMode === '2weeks') {
      const s = toYMD(anchor);
      return { startDate: s, endDate: addDays(s, 13) };
    }
    if (rangeMode === 'quarter') {
      const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
      const end = new Date(anchor.getFullYear(), anchor.getMonth() + 3, 0);
      return { startDate: toYMD(start), endDate: toYMD(end) };
    }
    // Default: 1 bulan berjalan
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    return { startDate: toYMD(start), endDate: toYMD(end) };
  }, [anchorDate, rangeMode]);

  const days = useMemo(() => getDaysInRange(startDate, endDate), [startDate, endDate]);

  // Group days by "Month Year" for the top header row
  const monthGroups = useMemo(() => {
    const groups: Array<{ key: string; label: string; count: number }> = [];
    for (const d of days) {
      const dt = parseYMD(d);
      const key = `${dt.getFullYear()}-${dt.getMonth()}`;
      const label = `${MONTHS_ID[dt.getMonth()]} ${dt.getFullYear()}`;
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.count += 1;
      } else {
        groups.push({ key, label, count: 1 });
      }
    }
    return groups;
  }, [days]);

  const loadCalendarData = useCallback(async () => {
    setLoading(true);
    try {
      const [activeMembers, rangeTasks] = await Promise.all([
        api.getMembers(true, !isAdmin),
        api.getTasks({
          start: startDate,
          end: endDate,
          activeMembersOnly: true,
          excludeAdmin: !isAdmin,
        }),
      ]);
      setMembers(activeMembers);
      setTasks(rangeTasks);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, isAdmin]);

  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);

  const handleNavigate = (dir: -1 | 1) => {
    const anchor = parseYMD(anchorDate);
    if (rangeMode === 'week') {
      setAnchorDate(addDays(anchorDate, dir * 7));
    } else if (rangeMode === '2weeks') {
      setAnchorDate(addDays(anchorDate, dir * 14));
    } else if (rangeMode === 'quarter') {
      setAnchorDate(toYMD(new Date(anchor.getFullYear(), anchor.getMonth() + dir * 3, 1)));
    } else {
      setAnchorDate(toYMD(new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1)));
    }
  };

  const handleRangeModeChange = (mode: RangeMode) => {
    setRangeMode(mode);
    if (mode === 'week' || mode === '2weeks') {
      // Snap near today if current month matches today, else anchor
      const now = new Date();
      const anchor = parseYMD(anchorDate);
      if (anchor.getFullYear() === now.getFullYear() && anchor.getMonth() === now.getMonth()) {
        // Start from Monday of current week
        const day = now.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        const monday = new Date(now);
        monday.setDate(now.getDate() + diff);
        setAnchorDate(toYMD(monday));
      }
      if (mode === 'week') setZoomIdx(4);
      else setZoomIdx(3);
    } else if (mode === 'month') {
      const anchor = parseYMD(anchorDate);
      setAnchorDate(toYMD(new Date(anchor.getFullYear(), anchor.getMonth(), 1)));
      setZoomIdx(2);
    } else {
      const anchor = parseYMD(anchorDate);
      setAnchorDate(toYMD(new Date(anchor.getFullYear(), anchor.getMonth(), 1)));
      setZoomIdx(0);
    }
  };

  const jumpToCurrentMonth = () => {
    const now = new Date();
    if (rangeMode === 'week' || rangeMode === '2weeks') {
      const day = now.getDay();
      const diff = day === 0 ? -6 : 1 - day;
      const monday = new Date(now);
      monday.setDate(now.getDate() + diff);
      setAnchorDate(toYMD(monday));
    } else {
      setAnchorDate(toYMD(new Date(now.getFullYear(), now.getMonth(), 1)));
    }
  };

  const filteredTasks = useMemo(() => {
    if (!clientFilter) return tasks;
    return tasks.filter((t) => String(t.client_id || '') === clientFilter);
  }, [tasks, clientFilter]);

  const getTasksForCell = (memberId: number, dateYmd: string) => {
    const weekend = isWeekend(dateYmd);
    return filteredTasks.filter(
      (t) =>
        t.member_id === memberId &&
        t.start_date <= dateYmd &&
        t.end_date >= dateYmd &&
        (!weekend || t.include_weekend === 1)
    );
  };

  const cellWidth = CELL_WIDTHS[zoomIdx];
  const modalTasks = modalState.member
    ? getTasksForCell(modalState.member.id, modalState.date)
    : [];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-blue-600" />
            Kalender Kerja Tim
          </h1>
          <p className="text-xs text-slate-500">
            Klik pada baris member & tanggal untuk melihat, menambah, atau mengedit task
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenExport && (
            <button
              type="button"
              onClick={onOpenExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 text-xs font-semibold shadow-2xs"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
          {onOpenUpload && (
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload CSV
            </button>
          )}
          {/* Client Filter */}
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Semua Client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Range Mode (Zoom Out / Zoom In Period) */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {(
              [
                ['week', '1 Minggu'],
                ['2weeks', '2 Minggu'],
                ['month', '1 Bulan'],
                ['quarter', '3 Bulan'],
              ] as Array<[RangeMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => handleRangeModeChange(mode)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  rangeMode === mode
                    ? 'bg-white text-blue-600 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Column Width Zoom In / Out */}
          <div className="inline-flex items-center gap-1 bg-slate-100 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
              disabled={zoomIdx === 0}
              title="Zoom Out Kolom"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white disabled:opacity-40"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-semibold text-slate-600 px-1">Zoom</span>
            <button
              type="button"
              onClick={() => setZoomIdx((i) => Math.min(CELL_WIDTHS.length - 1, i + 1))}
              disabled={zoomIdx === CELL_WIDTHS.length - 1}
              title="Zoom In Kolom"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-white disabled:opacity-40"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          {/* Date Navigation */}
          <div className="inline-flex items-center bg-white border border-slate-200 rounded-xl p-1">
            <button
              type="button"
              onClick={() => handleNavigate(-1)}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
              title="Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={jumpToCurrentMonth}
              className="px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-blue-600"
            >
              Bulan Ini
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(1)}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
              title="Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Calendar Matrix Grid */}
      {loading && members.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          Memuat kalender tim...
        </div>
      ) : members.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center text-sm text-slate-500">
          Tidak ada team member aktif. Silakan aktifkan atau tambahkan member di menu Team Members.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto calendar-scroll">
            <table className="border-collapse w-max min-w-full">
              <thead>
                {/* Row 1: Bulan & Tahun */}
                <tr className="bg-slate-100/90 border-b border-slate-200">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 bg-slate-100 border-r border-slate-200 px-4 py-3 text-left min-w-[220px] max-w-[240px]"
                  >
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Team Member
                    </div>
                    <div className="text-[11px] font-normal text-slate-400">
                      {members.length} anggota aktif
                    </div>
                  </th>
                  {monthGroups.map((g) => (
                    <th
                      key={g.key}
                      colSpan={g.count}
                      className="py-2 px-3 text-left text-xs font-bold text-slate-800 border-r border-slate-200 bg-slate-100/90"
                    >
                      {g.label}
                    </th>
                  ))}
                </tr>

                {/* Row 2: Tanggal & Hari */}
                <tr className="bg-slate-50 border-b border-slate-200">
                  {days.map((d) => {
                    const dt = parseYMD(d);
                    const dayNum = dt.getDate();
                    const dayName = DAYS_SHORT_ID[dt.getDay()];
                    const isToday = d === today;
                    const weekend = isWeekend(d);
                    return (
                      <th
                        key={d}
                        style={{ width: cellWidth, minWidth: cellWidth, maxWidth: cellWidth }}
                        className={`py-2 px-1 text-center border-r border-slate-200/80 select-none ${
                          isToday
                            ? 'bg-blue-600 text-white'
                            : weekend
                            ? 'bg-slate-100/80 text-slate-400'
                            : 'text-slate-700'
                        }`}
                      >
                        <div className="text-[10px] font-medium uppercase leading-none">{dayName}</div>
                        <div className="text-xs font-bold mt-1 leading-none">{dayNum}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {members.map((member) => (
                  <tr key={member.id} className="group">
                    {/* Sticky Member Row Header with Photo */}
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200 px-4 py-3 align-middle">
                      <div className="flex items-center gap-3">
                        <Avatar
                          src={member.avatar_url}
                          name={member.name}
                          color={member.color}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate max-w-[140px] flex items-center gap-1.5">
                            <span className="truncate">{member.name}</span>
                            {Number(member.is_admin ?? 0) === 1 && (
                              <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[9px] font-bold uppercase shrink-0">
                                Admin
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                            {member.role || 'Team Member'}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Date Cells */}
                    {days.map((d) => {
                      const cellTasks = getTasksForCell(member.id, d);
                      const isToday = d === today;
                      const weekend = isWeekend(d);
                      return (
                        <td
                          key={d}
                          onClick={() => setModalState({ open: true, member, date: d })}
                          style={{ width: cellWidth, minWidth: cellWidth, maxWidth: cellWidth }}
                          className={`border-r border-slate-200/70 p-1 align-top cursor-pointer transition-colors relative h-[84px] ${
                            isToday
                              ? 'bg-blue-50/50 hover:bg-blue-100/60'
                              : weekend
                              ? 'bg-slate-50/80 hover:bg-slate-100'
                              : 'bg-white hover:bg-blue-50/40'
                          }`}
                          title={`${member.name} • ${d} (${cellTasks.length} task)`}
                        >
                          {cellTasks.length === 0 ? (
                            <div className="w-full h-full flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                              <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                                <Plus className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          ) : cellWidth <= 42 ? (
                            /* Compact dot/count view when zoomed way out */
                            <div className="flex flex-col items-center gap-1 pt-1">
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                                {cellTasks.length}
                              </span>
                              <div className="flex gap-0.5 flex-wrap justify-center">
                                {cellTasks.slice(0, 3).map((t) => (
                                  <span
                                    key={t.id}
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: t.client_color || '#3B82F6' }}
                                  />
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {cellTasks.slice(0, 3).map((t) => {
                                const isDone = t.status === 'Done';
                                const bg = t.client_color || '#3B82F6';
                                const prog = getTaskProgress(t);
                                return (
                                  <div
                                    key={t.id}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium truncate text-white shadow-2xs ${
                                      isDone ? 'opacity-65 line-through' : ''
                                    }`}
                                    style={{ backgroundColor: bg }}
                                  >
                                    {prog ? `${prog.percent}% · ` : ''}
                                    {t.client_code ? `[${t.client_code}] ` : ''}
                                    {t.title}
                                  </div>
                                );
                              })}
                              {cellTasks.length > 3 && (
                                <div className="text-[10px] font-semibold text-blue-600 px-1">
                                  +{cellTasks.length - 3} lainnya
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="flex items-center gap-4 flex-wrap text-xs text-slate-500 px-1">
        <span className="font-semibold text-slate-700">Client:</span>
        {clients.map((c) => (
          <span key={c.id} className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} />
            {c.code || c.name}
          </span>
        ))}
      </div>

      {/* Popup Edit / Tambah Task */}
      <TaskModal
        open={modalState.open}
        member={modalState.member}
        date={modalState.date}
        tasksOnDate={modalTasks}
        clients={clients}
        onClose={() => setModalState((s) => ({ ...s, open: false }))}
        onChanged={loadCalendarData}
      />
    </div>
  );
};
