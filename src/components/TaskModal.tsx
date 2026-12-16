import React, { useState, useEffect } from 'react';
import { X, Plus, Pencil, Trash2, CheckCircle2, Clock, AlertCircle, Circle, CalendarRange } from 'lucide-react';
import type { Client, Member, Task, TaskPriority, TaskStatus } from '../types';
import { Avatar } from './Avatar';
import { ConfirmDialog, type ConfirmVariant } from './ConfirmDialog';
import { formatReadableDate, isWeekend } from '../utils/date';
import { formatNum, getTaskProgress } from '../utils/progress';
import { api } from '../api';

interface TaskModalProps {
  open: boolean;
  member: Member | null;
  date: string; // YYYY-MM-DD
  tasksOnDate: Task[];
  clients: Client[];
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

const STATUS_OPTIONS: TaskStatus[] = ['Todo', 'In Progress', 'Done', 'Blocked'];
const PRIORITY_OPTIONS: TaskPriority[] = ['Low', 'Medium', 'High'];

export function statusBadgeClass(status: string): string {
  switch (status) {
    case 'Done':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'In Progress':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Blocked':
      return 'bg-red-50 text-red-700 border-red-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case 'Done':
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
    case 'In Progress':
      return <Clock className="w-4 h-4 text-blue-600 shrink-0" />;
    case 'Blocked':
      return <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />;
    default:
      return <Circle className="w-4 h-4 text-slate-400 shrink-0" />;
  }
}

export const TaskModal: React.FC<TaskModalProps> = ({
  open,
  member,
  date,
  tasksOnDate,
  clients,
  onClose,
  onChanged,
}) => {
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [clientId, setClientId] = useState<string>('');
  const [status, setStatus] = useState<TaskStatus>('In Progress');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [includeWeekend, setIncludeWeekend] = useState(false);
  const [targetValue, setTargetValue] = useState('');
  const [progressValue, setProgressValue] = useState('');
  const [planMandays, setPlanMandays] = useState('');
  const [effortMandays, setEffortMandays] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    variant: ConfirmVariant;
    action: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setEditingTask(null);
      setShowForm(tasksOnDate.length === 0);
      resetForm();
    }
  }, [open, date, member?.id]);

  function resetForm() {
    setTitle('');
    setDescription('');
    const internalClient = clients.find(
      (c) =>
        c.name.trim().toLowerCase() === 'internal' ||
        c.code.trim().toLowerCase() === 'int' ||
        c.name.trim().toLowerCase().includes('internal')
    );
    const defaultClient = internalClient ?? clients[0];
    setClientId(defaultClient?.id ? String(defaultClient.id) : '');
    setStatus('In Progress');
    setPriority('Medium');
    setStartDate('');
    setEndDate('');
    // Default OFF; otomatis ON jika klik tanggal Sabtu/Minggu di kalender
    setIncludeWeekend(isWeekend(date));
    setTargetValue('');
    setProgressValue('');
    setPlanMandays('');
    setEffortMandays('');
    setError('');
  }

  function startEdit(task: Task) {
    setEditingTask(task);
    setShowForm(true);
    setTitle(task.title);
    setDescription(task.description || '');
    setClientId(task.client_id ? String(task.client_id) : '');
    setStatus(task.status);
    setPriority(task.priority);
    if (task.has_target_range || task.start_date !== task.end_date) {
      setStartDate(task.start_date);
      setEndDate(task.end_date);
    } else {
      setStartDate('');
      setEndDate('');
    }
    setIncludeWeekend(Boolean(task.include_weekend));
    setTargetValue(
      task.target_value !== null && task.target_value !== undefined ? String(task.target_value) : ''
    );
    setProgressValue(
      task.progress_value !== null && task.progress_value !== undefined
        ? String(task.progress_value)
        : ''
    );
    setPlanMandays(
      task.plan_mandays !== null && task.plan_mandays !== undefined ? String(task.plan_mandays) : ''
    );
    setEffortMandays(
      task.effort_mandays !== null && task.effort_mandays !== undefined
        ? String(task.effort_mandays)
        : ''
    );
    setError('');
  }

  function startAdd() {
    setEditingTask(null);
    resetForm();
    setShowForm(true);
  }

  if (!open || !member) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Judul task wajib diisi');
      return;
    }
    setError('');
    const isEdit = Boolean(editingTask);
    const trimmedTitle = title.trim();
    setConfirmState({
      open: true,
      title: isEdit ? 'Konfirmasi Edit Task' : 'Konfirmasi Tambah Task',
      message: isEdit
        ? `Simpan perubahan pada task "${trimmedTitle}" untuk ${member!.name}?`
        : `Tambahkan task baru "${trimmedTitle}" untuk ${member!.name}?`,
      confirmLabel: isEdit ? 'Ya, Simpan Perubahan' : 'Ya, Tambahkan',
      variant: 'primary',
      action: async () => {
        setSaving(true);
        try {
          const payload = {
            member_id: member!.id,
            client_id: clientId ? Number(clientId) : null,
            title: trimmedTitle,
            description: description.trim(),
            status,
            priority,
            start_date: startDate,
            end_date: endDate,
            include_weekend: includeWeekend ? 1 : 0,
            target_value: targetValue.trim() !== '' ? Number(targetValue) : null,
            progress_value: progressValue.trim() !== '' ? Number(progressValue) : null,
            plan_mandays: planMandays.trim() !== '' ? Number(planMandays) : null,
            effort_mandays: effortMandays.trim() !== '' ? Number(effortMandays) : null,
            clicked_date: date,
          };
          if (editingTask) {
            await api.updateTask(editingTask.id, payload);
          } else {
            await api.createTask(payload);
          }
          await onChanged();
          setShowForm(false);
          setEditingTask(null);
          resetForm();
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : 'Gagal menyimpan task');
        } finally {
          setSaving(false);
        }
      },
    });
  }

  function handleQuickStatus(task: Task, nextStatus: TaskStatus) {
    setConfirmState({
      open: true,
      title: 'Konfirmasi Ubah Status',
      message: `Ubah status task "${task.title}" menjadi "${nextStatus}"?`,
      confirmLabel: 'Ya, Ubah Status',
      variant: 'warning',
      action: async () => {
        await api.updateTask(task.id, { status: nextStatus });
        await onChanged();
      },
    });
  }

  function handleDelete(task: Task) {
    setConfirmState({
      open: true,
      title: 'Konfirmasi Hapus Task',
      message: `Hapus task "${task.title}"? Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Ya, Hapus',
      variant: 'danger',
      action: async () => {
        await api.deleteTask(task.id);
        if (editingTask?.id === task.id) {
          setEditingTask(null);
          setShowForm(false);
        }
        await onChanged();
      },
    });
  }

  async function runConfirmedAction() {
    if (!confirmState) return;
    setConfirmLoading(true);
    try {
      await confirmState.action();
    } finally {
      setConfirmLoading(false);
      setConfirmState(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <Avatar src={member.avatar_url} name={member.name} color={member.color} size="lg" />
            <div>
              <h3 className="text-base font-bold text-slate-900">{member.name}</h3>
              <div className="text-xs text-slate-500 flex items-center gap-2">
                <span>{member.role || 'Team Member'}</span>
                <span>•</span>
                <span className="font-semibold text-blue-600">{formatReadableDate(date)}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!showForm && (
              <button
                type="button"
                onClick={startAdd}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Task
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Task List on this date */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Daftar Task pada {formatReadableDate(date)} ({tasksOnDate.length})
              </h4>
            </div>

            {tasksOnDate.length === 0 ? (
              <div className="text-center py-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-sm text-slate-500">
                Belum ada task pada tanggal ini. Tambahkan task baru di bawah.
              </div>
            ) : (
              <div className="space-y-2.5">
                {tasksOnDate.map((t) => (
                  <div
                    key={t.id}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      editingTask?.id === t.id
                        ? 'border-blue-400 bg-blue-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickStatus(t, t.status === 'Done' ? 'In Progress' : 'Done')
                          }
                          title="Klik untuk toggle Done / In Progress"
                          className="mt-0.5 hover:scale-110 transition-transform"
                        >
                          <StatusIcon status={t.status} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-sm font-semibold ${
                                t.status === 'Done' ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {t.title}
                            </span>
                            {t.client_name && (
                              <span
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold text-white"
                                style={{ backgroundColor: t.client_color || '#6366F1' }}
                              >
                                {t.client_code || t.client_name}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${statusBadgeClass(
                                t.status
                              )}`}
                            >
                              {t.status}
                            </span>
                          </div>
                          {t.description && (
                            <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">
                              {t.description}
                            </p>
                          )}
                          {(() => {
                            const prog = getTaskProgress(t);
                            if (!prog) return null;
                            return (
                              <div className="mt-2 max-w-xs">
                                <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
                                  <span className="text-slate-600">
                                    Progress: {formatNum(prog.progress)} / {formatNum(prog.target)}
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
                                    className={`h-full rounded-full transition-all ${
                                      prog.percent >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                                    }`}
                                    style={{ width: `${prog.barPercent}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })()}
                          <div className="flex items-center gap-3 mt-1.5 text-[11px] text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <CalendarRange className="w-3 h-3" />
                              {t.start_date === t.end_date
                                ? `Hanya ${formatReadableDate(t.start_date)}`
                                : `${formatReadableDate(t.start_date)} → ${formatReadableDate(t.end_date)}`}
                            </span>
                            <span>Prioritas: {t.priority}</span>
                            {(t.plan_mandays !== null && t.plan_mandays !== undefined) && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 font-medium">
                                Plan: {formatNum(Number(t.plan_mandays))} MD
                              </span>
                            )}
                            {(t.effort_mandays !== null && t.effort_mandays !== undefined) && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-700 font-medium">
                                Effort: {formatNum(Number(t.effort_mandays))} MD
                              </span>
                            )}
                            {t.include_weekend === 1 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 font-medium">
                                Termasuk Weekend
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(t)}
                          title="Edit task"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(t)}
                          title="Hapus task"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add / Edit Form */}
          {showForm && (
            <form
              onSubmit={handleSubmit}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">
                  {editingTask ? 'Edit Task' : 'Tambah Task Baru'}
                </h4>
                {tasksOnDate.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      setEditingTask(null);
                    }}
                    className="text-xs text-slate-500 hover:text-slate-700"
                  >
                    Tutup Form
                  </button>
                )}
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Judul Pekerjaan / Task *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Solving ticket CNAF & cek datamart"
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Client</label>
                  <select
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">— Tanpa Client —</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Prioritas</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {PRIORITY_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Start (Opsional)
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Selesai (Opsional)
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                * Jika Target Start & Target Selesai dikosongkan, task otomatis berlaku hanya pada tanggal{' '}
                <strong>{formatReadableDate(date)}</strong>.
              </p>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-slate-200">
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Pekerjaan Termasuk Sabtu &amp; Minggu (Weekend)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {!editingTask && isWeekend(date) && includeWeekend
                      ? 'Otomatis ON karena Anda memilih tanggal Sabtu/Minggu di kalender.'
                      : includeWeekend
                      ? 'Task ini akan tetap tampil pada hari Sabtu & Minggu.'
                      : 'Default OFF — hari Sabtu & Minggu dilewati (skip) untuk task lintas hari.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIncludeWeekend((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    includeWeekend ? 'bg-amber-500' : 'bg-slate-300'
                  }`}
                  aria-label="Toggle pekerjaan termasuk Sabtu dan Minggu"
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      includeWeekend ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Target & Progress (Opsional) */}
              <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target (Angka, Opsional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      placeholder="Contoh: 100"
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Progress (Angka, Opsional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={progressValue}
                      onChange={(e) => setProgressValue(e.target.value)}
                      placeholder="Contoh: 40"
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
                {(() => {
                  const preview = getTaskProgress({
                    target_value: targetValue.trim() !== '' ? Number(targetValue) : null,
                    progress_value: progressValue.trim() !== '' ? Number(progressValue) : null,
                  });
                  if (!preview) {
                    return (
                      <p className="text-[11px] text-slate-400">
                        Isi <strong>Target</strong> (angka &gt; 0) untuk menampilkan persentase pencapaian di dashboard.
                      </p>
                    );
                  }
                  return (
                    <div>
                      <div className="flex items-center justify-between text-xs font-semibold mb-1">
                        <span className="text-slate-600">
                          Pencapaian: {formatNum(preview.progress)} / {formatNum(preview.target)}
                        </span>
                        <span
                          className={
                            preview.percent >= 100 ? 'text-emerald-600' : 'text-blue-600'
                          }
                        >
                          {preview.percent}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            preview.percent >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${preview.barPercent}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Plan Mandays & Effort Mandays (Opsional) */}
              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Plan Mandays (Angka, Opsional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={planMandays}
                      onChange={(e) => setPlanMandays(e.target.value)}
                      placeholder="Contoh: 2"
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Effort Mandays (Angka, Opsional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={effortMandays}
                      onChange={(e) => setEffortMandays(e.target.value)}
                      placeholder="Contoh: 1.5"
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan / Deskripsi (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detail pekerjaan, nomor tiket Jira, atau catatan progres..."
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : editingTask ? 'Simpan Perubahan' : 'Tambahkan Task'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmState?.open)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        loading={confirmLoading}
        onConfirm={runConfirmedAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
};
