import type { Task } from '../types';

export interface TaskProgressInfo {
  target: number;
  progress: number;
  percent: number; // raw rounded percent (can exceed 100 if progress > target)
  barPercent: number; // clamped 0..100 for bar width
}

export function getTaskProgress(
  task: Pick<Task, 'target_value' | 'progress_value'>
): TaskProgressInfo | null {
  const target = task.target_value;
  if (target === null || target === undefined || Number.isNaN(Number(target)) || Number(target) <= 0) {
    return null;
  }
  const t = Number(target);
  const p =
    task.progress_value === null ||
    task.progress_value === undefined ||
    Number.isNaN(Number(task.progress_value))
      ? 0
      : Number(task.progress_value);
  const rawPct = Math.round((p / t) * 100);
  const barPercent = Math.max(0, Math.min(100, rawPct));
  return {
    target: t,
    progress: p,
    percent: rawPct,
    barPercent,
  };
}

export function formatNum(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString('id-ID') : n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function isTaskOverdue(task: Pick<Task, 'status' | 'end_date'>, todayYmd: string): boolean {
  return task.status !== 'Done' && Boolean(task.end_date) && task.end_date < todayYmd;
}
