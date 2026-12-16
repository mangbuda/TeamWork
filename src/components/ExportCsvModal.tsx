import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Download, FileDown, Calendar, Users, Loader2, CheckCircle2 } from 'lucide-react';
import type { Client, Member, Task } from '../types';
import { api } from '../api';
import { Avatar } from './Avatar';
import { formatReadableDate, getTodayYMD, toYMD } from '../utils/date';
import { getTaskProgress } from '../utils/progress';

interface ExportCsvModalProps {
  open: boolean;
  members: Member[];
  clients: Client[];
  isAdmin: boolean;
  onClose: () => void;
}

type ExportFormat = 'full' | 'template';

function escapeCsvCell(value: string, delim: string): string {
  const s = value ?? '';
  if (s.includes(delim) || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function sanitizeFilePart(text: string): string {
  return text
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export const ExportCsvModal: React.FC<ExportCsvModalProps> = ({
  open,
  members,
  clients,
  isAdmin,
  onClose,
}) => {
  const visibleMembers = useMemo(
    () => members.filter((m) => isAdmin || Number(m.is_admin ?? 0) !== 1),
    [members, isAdmin]
  );
  const activeMembers = useMemo(
    () => visibleMembers.filter((m) => m.is_active === 1),
    [visibleMembers]
  );

  const getMonthBounds = () => {
    const now = new Date();
    const start = toYMD(new Date(now.getFullYear(), now.getMonth(), 1));
    const end = toYMD(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    return { start, end };
  };

  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(() => getMonthBounds().start);
  const [endDate, setEndDate] = useState<string>(() => getMonthBounds().end);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('full');
  const [delimiter, setDelimiter] = useState<',' | ';'>(',');

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [exportedMsg, setExportedMsg] = useState('');

  useEffect(() => {
    if (open) {
      const bounds = getMonthBounds();
      setStartDate(bounds.start);
      setEndDate(bounds.end);
      setSelectedMemberId('all');
      setSelectedClientId('');
      setExportFormat('full');
      setExportedMsg('');
      setError('');
    }
  }, [open]);

  const fetchPreview = useCallback(async () => {
    if (!open || !startDate || !endDate) return;
    if (startDate > endDate) {
      setError('Tanggal mulai tidak boleh lebih besar dari tanggal selesai');
      setTasks([]);
      return;
    }
    setLoading(true);
    setError('');
    setExportedMsg('');
    try {
      const res = await api.getTasks({
        start: startDate,
        end: endDate,
        memberId: selectedMemberId !== 'all' ? Number(selectedMemberId) : undefined,
        clientId: selectedClientId ? Number(selectedClientId) : undefined,
        activeMembersOnly: selectedMemberId === 'all',
        excludeAdmin: !isAdmin,
      });
      // Sort by member name, then start_date ascending
      res.sort((a, b) => {
        const mCmp = (a.member_name || '').localeCompare(b.member_name || '');
        if (mCmp !== 0) return mCmp;
        return a.start_date.localeCompare(b.start_date);
      });
      setTasks(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengambil data task');
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, [open, startDate, endDate, selectedMemberId, selectedClientId, isAdmin]);

  useEffect(() => {
    fetchPreview();
  }, [fetchPreview]);

  if (!open) return null;

  const selectedMember =
    selectedMemberId !== 'all'
      ? members.find((m) => String(m.id) === selectedMemberId) || null
      : null;

  const applyPreset = (preset: 'today' | 'week' | 'month' | 'year') => {
    const now = new Date();
    if (preset === 'today') {
      const t = getTodayYMD();
      setStartDate(t);
      setEndDate(t);
    } else if (preset === 'week') {
      const day = now.getDay();
      const diff = day === 0 ? -6 : 1 - day;
      const mon = new Date(now);
      mon.setDate(now.getDate() + diff);
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      setStartDate(toYMD(mon));
      setEndDate(toYMD(sun));
    } else if (preset === 'month') {
      const b = getMonthBounds();
      setStartDate(b.start);
      setEndDate(b.end);
    } else {
      setStartDate(`${now.getFullYear()}-01-01`);
      setEndDate(`${now.getFullYear()}-12-31`);
    }
  };

  const handleDownload = () => {
    if (tasks.length === 0) return;

    const lines: string[] = [];
    if (exportFormat === 'template') {
      lines.push(['task', 'kode_client', 'tanggal_start', 'tanggal_selesai'].join(delimiter));
      for (const t of tasks) {
        const endVal = t.start_date === t.end_date && !t.has_target_range ? '' : t.end_date;
        lines.push(
          [
            escapeCsvCell(t.title, delimiter),
            escapeCsvCell(t.client_code || t.client_name || '', delimiter),
            escapeCsvCell(t.start_date, delimiter),
            escapeCsvCell(endVal, delimiter),
          ].join(delimiter)
        );
      }
    } else {
      lines.push(
        [
          'Team Member',
          'Task',
          'Kode Client',
          'Nama Client',
          'Tanggal Start',
          'Tanggal Selesai',
          'Status',
          'Prioritas',
          'Target',
          'Progress',
          'Persentase (%)',
          'Plan Mandays',
          'Effort Mandays',
          'Catatan',
        ].join(delimiter)
      );
      for (const t of tasks) {
        const prog = getTaskProgress(t);
        lines.push(
          [
            escapeCsvCell(t.member_name || '', delimiter),
            escapeCsvCell(t.title, delimiter),
            escapeCsvCell(t.client_code || '', delimiter),
            escapeCsvCell(t.client_name || '', delimiter),
            escapeCsvCell(t.start_date, delimiter),
            escapeCsvCell(t.end_date, delimiter),
            escapeCsvCell(t.status, delimiter),
            escapeCsvCell(t.priority, delimiter),
            escapeCsvCell(
              t.target_value !== null && t.target_value !== undefined ? String(t.target_value) : '',
              delimiter
            ),
            escapeCsvCell(
              t.progress_value !== null && t.progress_value !== undefined
                ? String(t.progress_value)
                : '',
              delimiter
            ),
            escapeCsvCell(prog ? `${prog.percent}%` : '', delimiter),
            escapeCsvCell(
              t.plan_mandays !== null && t.plan_mandays !== undefined ? String(t.plan_mandays) : '',
              delimiter
            ),
            escapeCsvCell(
              t.effort_mandays !== null && t.effort_mandays !== undefined
                ? String(t.effort_mandays)
                : '',
              delimiter
            ),
            escapeCsvCell(t.description || '', delimiter),
          ].join(delimiter)
        );
      }
    }

    const memberPart = selectedMember ? sanitizeFilePart(selectedMember.name) : 'Semua_Member';
    const fileName = `export_task_${memberPart}_${startDate}_sd_${endDate}.csv`;

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setExportedMsg(`Berhasil mengunduh ${fileName} (${tasks.length} task)`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <FileDown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Export Task ke CSV</h3>
              <p className="text-xs text-slate-500">
                Export daftar pekerjaan per team member atau seluruh tim berdasarkan rentang tanggal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Filters Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Team Member */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                <Users className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                Team Member
              </label>
              <div className="flex items-center gap-2.5">
                {selectedMember && (
                  <Avatar
                    src={selectedMember.avatar_url}
                    name={selectedMember.name}
                    color={selectedMember.color}
                    size="sm"
                  />
                )}
                <select
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="all">Semua Team Member Aktif ({activeMembers.length})</option>
                  {visibleMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} {m.is_active === 0 ? '(Nonaktif)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Client */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Client (Opsional)
              </label>
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">Semua Client</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code ? `[${c.code}] ` : ''}
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Rentang Waktu */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                Rentang Waktu
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    ['today', 'Hari Ini'],
                    ['week', 'Minggu Ini'],
                    ['month', 'Bulan Ini'],
                    ['year', 'Tahun Ini'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-300 hover:text-emerald-700 text-[11px] font-semibold text-slate-600 transition-colors"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Dari Tanggal
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Format & Delimiter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Format Kolom CSV
              </label>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 w-full">
                <button
                  type="button"
                  onClick={() => setExportFormat('full')}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                    exportFormat === 'full'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Lengkap (Laporan)
                </button>
                <button
                  type="button"
                  onClick={() => setExportFormat('template')}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                    exportFormat === 'template'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Format Upload (4 Kolom)
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Pemisah Kolom (Delimiter)
              </label>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 w-full">
                <button
                  type="button"
                  onClick={() => setDelimiter(',')}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                    delimiter === ','
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Koma ( , )
                </button>
                <button
                  type="button"
                  onClick={() => setDelimiter(';')}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                    delimiter === ';'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Titik Koma ( ; ) Excel ID
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {exportedMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{exportedMsg}</span>
            </div>
          )}

          {/* Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                Preview Data ({tasks.length} task ditemukan)
              </span>
              {startDate && endDate && startDate <= endDate && (
                <span className="text-slate-400">
                  {formatReadableDate(startDate)} – {formatReadableDate(endDate)}
                </span>
              )}
            </div>

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2 border border-slate-200 rounded-xl">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                Memuat data task...
              </div>
            ) : tasks.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                Tidak ada task pada rentang waktu dan filter yang dipilih.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 px-3">Member</th>
                      <th className="py-2 px-3">Task</th>
                      <th className="py-2 px-3">Client</th>
                      <th className="py-2 px-3">Start</th>
                      <th className="py-2 px-3">Selesai</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tasks.slice(0, 50).map((t) => (
                      <tr key={t.id} className="bg-white">
                        <td className="py-2 px-3 whitespace-nowrap font-medium text-slate-700">
                          {t.member_name}
                        </td>
                        <td className="py-2 px-3 text-slate-900 max-w-[220px] truncate">
                          {t.title}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {t.client_name ? (
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold text-white"
                              style={{ backgroundColor: t.client_color || '#6366F1' }}
                            >
                              {t.client_code || t.client_name}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap text-slate-600">{t.start_date}</td>
                        <td className="py-2 px-3 whitespace-nowrap text-slate-600">{t.end_date}</td>
                        <td className="py-2 px-3 whitespace-nowrap text-slate-600">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {tasks.length > 50 && (
                  <div className="py-2 px-3 bg-slate-50 text-[11px] text-slate-500 text-center border-t border-slate-100">
                    Menampilkan 50 dari {tasks.length} task. Semua {tasks.length} task akan ikut di-export ke CSV.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-200/70"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={loading || tasks.length === 0 || Boolean(error)}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 shadow-xs"
          >
            <Download className="w-4 h-4" />
            Download CSV ({tasks.length})
          </button>
        </div>
      </div>
    </div>
  );
};
