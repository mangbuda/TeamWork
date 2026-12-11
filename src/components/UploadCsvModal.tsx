import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Copy,
  Check,
  Info,
} from 'lucide-react';
import type { Client, Member } from '../types';
import { api } from '../api';
import { Avatar } from './Avatar';
import { ConfirmDialog } from './ConfirmDialog';

interface UploadCsvModalProps {
  open: boolean;
  members: Member[];
  clients: Client[];
  isAdmin: boolean;
  onClose: () => void;
  onUploaded: () => Promise<void> | void;
}

interface ParsedRow {
  rowNum: number;
  title: string;
  clientCode: string;
  matchedClient: Client | null;
  startDate: string;
  endDate: string;
  error?: string;
  warning?: string;
}

function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return '';

  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  return null;
}

function parseCsvText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  // Auto-detect delimiter (, or ;) from header line
  const firstLine = lines[0];
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delim = semicolonCount > commaCount ? ';' : ',';

  const parseLine = (line: string): string[] => {
    const res: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          res.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
    }
    res.push(cur.trim());
    return res;
  };

  return lines.map(parseLine);
}

export const UploadCsvModal: React.FC<UploadCsvModalProps> = ({
  open,
  members,
  clients,
  isAdmin,
  onClose,
  onUploaded,
}) => {
  const activeMembers = useMemo(
    () => members.filter((m) => m.is_active === 1 && (isAdmin || Number(m.is_admin ?? 0) !== 1)),
    [members, isAdmin]
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [parseError, setParseError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<{ inserted: number; skipped: number; errors: string[] } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedMemberId('');
      setFileName('');
      setRows([]);
      setParseError('');
      setResult(null);
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [open]);

  const clientLookup = useMemo(() => {
    const map = new Map<string, Client>();
    for (const c of clients) {
      if (c.code) map.set(c.code.trim().toUpperCase(), c);
      if (c.name) map.set(c.name.trim().toUpperCase(), c);
    }
    return map;
  }, [clients]);

  const selectedMember = useMemo(
    () => activeMembers.find((m) => String(m.id) === selectedMemberId) || null,
    [activeMembers, selectedMemberId]
  );

  if (!open) return null;

  const handleDownloadTemplate = () => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d1 = String(today.getDate()).padStart(2, '0');
    const d2 = String(Math.min(28, today.getDate() + 2)).padStart(2, '0');
    const sampleCode1 = clients[0]?.code || 'CNAF';
    const sampleCode2 = clients[1]?.code || 'SMSF';

    const csvContent = [
      'task,kode_client,tanggal_start,tanggal_selesai',
      `"Contoh task rentang beberapa hari",${sampleCode1},${y}-${m}-${d1},${y}-${m}-${d2}`,
      `"Contoh task 1 hari (tanggal selesai dikosongkan)",${sampleCode2},${y}-${m}-${d1},`,
    ].join('\r\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template_upload_task.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1500);
  };

  const handleFileSelected = (file: File | undefined) => {
    setParseError('');
    setResult(null);
    setRows([]);
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setParseError('File harus berformat .csv');
      return;
    }

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const matrix = parseCsvText(text);
      if (matrix.length < 2) {
        setParseError('File CSV kosong atau tidak memiliki baris data di bawah header.');
        return;
      }

      const headers = matrix[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
      const taskIdx = headers.findIndex((h) =>
        ['task', 'judul', 'pekerjaan', 'title', 'nama_task'].includes(h)
      );
      const clientIdx = headers.findIndex((h) =>
        ['kode_client', 'kodeclient', 'client', 'client_code', 'kode'].includes(h)
      );
      const startIdx = headers.findIndex((h) =>
        ['tanggal_start', 'tgl_start', 'start_date', 'start', 'tanggal_mulai', 'tanggal'].includes(h)
      );
      const endIdx = headers.findIndex((h) =>
        ['tanggal_selesai', 'tgl_selesai', 'end_date', 'end', 'target_selesai', 'selesai'].includes(h)
      );

      // Fallback positional if header uses standard 4 columns
      const iTask = taskIdx !== -1 ? taskIdx : 0;
      const iClient = clientIdx !== -1 ? clientIdx : 1;
      const iStart = startIdx !== -1 ? startIdx : 2;
      const iEnd = endIdx !== -1 ? endIdx : 3;

      const parsed: ParsedRow[] = [];
      for (let r = 1; r < matrix.length; r++) {
        const cols = matrix[r];
        const title = (cols[iTask] || '').trim();
        const clientCode = (cols[iClient] || '').trim();
        const rawStart = (cols[iStart] || '').trim();
        const rawEnd = (cols[iEnd] || '').trim();

        // Skip completely empty rows
        if (!title && !clientCode && !rawStart && !rawEnd) continue;

        const normStart = normalizeDate(rawStart);
        const normEnd = rawEnd ? normalizeDate(rawEnd) : '';
        const matchedClient = clientCode ? clientLookup.get(clientCode.toUpperCase()) || null : null;

        let error: string | undefined;
        let warning: string | undefined;

        if (!title) {
          error = 'Kolom task kosong';
        } else if (!rawStart || !normStart) {
          error = `Tanggal start tidak valid ("${rawStart}") — pakai YYYY-MM-DD atau DD/MM/YYYY`;
        } else if (rawEnd && !normEnd) {
          error = `Tanggal selesai tidak valid ("${rawEnd}")`;
        }

        if (!error && clientCode && !matchedClient) {
          warning = `Kode client "${clientCode}" tidak terdaftar (akan disimpan tanpa client)`;
        }

        parsed.push({
          rowNum: r,
          title,
          clientCode,
          matchedClient,
          startDate: normStart || rawStart,
          endDate: normEnd || '',
          error,
          warning,
        });
      }

      if (parsed.length === 0) {
        setParseError('Tidak ada baris data yang ditemukan di file CSV.');
        return;
      }
      setRows(parsed);
    };
    reader.readAsText(file, 'utf-8');
  };

  const validRows = rows.filter((r) => !r.error);
  const invalidRows = rows.filter((r) => Boolean(r.error));

  const executeUpload = async () => {
    if (!selectedMemberId || validRows.length === 0) return;
    setUploading(true);
    setParseError('');
    try {
      const res = await api.bulkCreateTasks({
        member_id: Number(selectedMemberId),
        items: validRows.map((r) => ({
          title: r.title,
          client_code: r.clientCode,
          start_date: r.startDate,
          end_date: r.endDate,
        })),
      });
      setResult(res);
      await onUploaded();
    } catch (err: unknown) {
      setParseError(err instanceof Error ? err.message : 'Gagal mengupload data CSV');
    } finally {
      setUploading(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Upload Task dari CSV</h3>
              <p className="text-xs text-slate-500">
                Pilih team member terlebih dahulu, lalu upload file CSV berisi daftar task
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
          {/* Step 1: Pilih Team Member */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              1. Pilih Team Member *
            </label>
            <div className="flex items-center gap-3">
              {selectedMember && (
                <Avatar
                  src={selectedMember.avatar_url}
                  name={selectedMember.name}
                  color={selectedMember.color}
                  size="md"
                />
              )}
              <select
                value={selectedMemberId}
                onChange={(e) => {
                  setSelectedMemberId(e.target.value);
                  setResult(null);
                }}
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Pilih Team Member terlebih dahulu —</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.role ? `(${m.role})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Template Download + Client Code Reference */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2 text-xs text-slate-600">
                <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  Kolom CSV: <code className="font-semibold text-slate-800">task</code>,{' '}
                  <code className="font-semibold text-slate-800">kode_client</code>,{' '}
                  <code className="font-semibold text-slate-800">tanggal_start</code>,{' '}
                  <code className="font-semibold text-slate-800">tanggal_selesai</code> (opsional).
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Format tanggal: <strong>YYYY-MM-DD</strong> atau <strong>DD/MM/YYYY</strong>. Jika{' '}
                    <strong>tanggal_selesai</strong> kosong, task otomatis hanya berlaku pada{' '}
                    <strong>tanggal_start</strong>.
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 text-xs font-semibold shadow-2xs shrink-0 self-start"
              >
                <Download className="w-3.5 h-3.5" />
                Download Template CSV
              </button>
            </div>

            {/* Daftar Kode Client */}
            <div className="pt-2 border-t border-slate-200/80">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Informasi List Kode Client (klik untuk copy kode):
              </div>
              {clients.length === 0 ? (
                <div className="text-xs text-slate-400">Belum ada data client.</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {clients.map((c) => {
                    const code = c.code || c.name;
                    const isCopied = copiedCode === code;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleCopyCode(code)}
                        title={`Klik untuk copy kode "${code}" (${c.name})`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-300 text-xs transition-colors"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="font-bold text-slate-800">{code}</span>
                        {c.name.toUpperCase() !== code.toUpperCase() && (
                          <span className="text-[11px] text-slate-500">— {c.name}</span>
                        )}
                        {isCopied ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3 text-slate-300" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Upload File CSV */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              2. Pilih File CSV *
            </label>
            <div
              onClick={() => {
                if (selectedMemberId) fileInputRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!selectedMemberId) return;
                handleFileSelected(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                selectedMemberId
                  ? 'border-blue-300 bg-blue-50/30 hover:bg-blue-50/60 cursor-pointer'
                  : 'border-slate-200 bg-slate-100/70 opacity-60 cursor-not-allowed'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                disabled={!selectedMemberId}
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
                className="hidden"
              />
              <Upload className="w-7 h-7 mx-auto text-blue-600 mb-2" />
              {!selectedMemberId ? (
                <p className="text-sm font-medium text-slate-500">
                  Pilih Team Member di atas terlebih dahulu untuk mengaktifkan upload CSV
                </p>
              ) : fileName ? (
                <div>
                  <p className="text-sm font-semibold text-slate-900">{fileName}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Klik di sini untuk mengganti file CSV lain
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    Klik untuk pilih file CSV atau tarik (drag & drop) ke sini
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mendukung pemisah koma (<code>,</code>) maupun titik koma (<code>;</code>) dari Excel
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Error / Result Banners */}
          {parseError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {result && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  Upload berhasil! {result.inserted} task ditambahkan untuk {selectedMember?.name}.
                </div>
                {result.skipped > 0 && (
                  <div className="text-xs text-emerald-700 mt-0.5">
                    {result.skipped} baris dilewati karena tidak valid.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Preview Table */}
          {rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">
                  Preview Data ({validRows.length} siap upload
                  {invalidRows.length > 0 ? `, ${invalidRows.length} error` : ''})
                </span>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">Task</th>
                      <th className="py-2 px-3">Client</th>
                      <th className="py-2 px-3">Start</th>
                      <th className="py-2 px-3">Selesai</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.rowNum} className={r.error ? 'bg-red-50/60' : 'bg-white'}>
                        <td className="py-2 px-3 text-slate-400">{r.rowNum}</td>
                        <td className="py-2 px-3 font-medium text-slate-800 max-w-[240px] truncate">
                          {r.title || <span className="text-red-500 italic">(kosong)</span>}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {r.matchedClient ? (
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold text-white"
                              style={{ backgroundColor: r.matchedClient.color }}
                            >
                              {r.matchedClient.code || r.matchedClient.name}
                            </span>
                          ) : r.clientCode ? (
                            <span className="text-amber-600 font-medium">{r.clientCode} (?)</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap text-slate-700">{r.startDate}</td>
                        <td className="py-2 px-3 whitespace-nowrap text-slate-500">
                          {r.endDate ? (
                            r.endDate
                          ) : (
                            <span className="text-[11px] italic text-slate-400">1 hari saja</span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {r.error ? (
                            <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              {r.error}
                            </span>
                          ) : r.warning ? (
                            <span
                              className="inline-flex items-center gap-1 text-amber-600"
                              title={r.warning}
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Kode tak dikenal
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              Siap
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-200/70"
          >
            {result ? 'Tutup' : 'Batal'}
          </button>
          {!result && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={!selectedMemberId || validRows.length === 0 || uploading}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 shadow-xs"
            >
              <Upload className="w-4 h-4" />
              {uploading
                ? 'Mengupload...'
                : `Upload ${validRows.length > 0 ? `${validRows.length} Task` : 'CSV'}`}
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Konfirmasi Upload CSV"
        message={`Tambahkan ${validRows.length} task dari file "${fileName}" untuk ${selectedMember?.name || 'member terpilih'}?`}
        confirmLabel="Ya, Upload Task"
        variant="primary"
        loading={uploading}
        onConfirm={executeUpload}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
