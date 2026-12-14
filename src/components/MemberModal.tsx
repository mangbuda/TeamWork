import React, { useState, useEffect } from 'react';
import { X, Upload } from 'lucide-react';
import type { Member } from '../types';
import { Avatar } from './Avatar';
import { ConfirmDialog } from './ConfirmDialog';

interface MemberModalProps {
  open: boolean;
  member: Member | null;
  onClose: () => void;
  onSave: (data: Partial<Member>) => Promise<void>;
}

const PRESET_COLORS = [
  '#2563EB',
  '#7C3AED',
  '#059669',
  '#D97706',
  '#DC2626',
  '#0891B2',
  '#DB2777',
  '#4F46E5',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function compressAvatarImage(file: File, maxSize = 256, quality = 0.8): Promise<{ dataUrl: string; approxBytes: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid'));
      img.onload = () => {
        // Center-crop square lalu resize ke maxSize x maxSize
        const side = Math.min(img.width, img.height);
        const sx = Math.floor((img.width - side) / 2);
        const sy = Math.floor((img.height - side) / 2);
        const targetSize = Math.min(maxSize, side);

        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak didukung browser'));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

        // Gunakan WebP jika didukung browser, fallback ke JPEG
        let dataUrl = canvas.toDataURL('image/webp', quality);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        const base64Part = dataUrl.split(',')[1] || '';
        const approxBytes = Math.round((base64Part.length * 3) / 4);
        resolve({ dataUrl, approxBytes });
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      } else {
        reject(new Error('Gagal memuat preview gambar'));
      }
    };
    reader.readAsDataURL(file);
  });
}

export const MemberModal: React.FC<MemberModalProps> = ({ open, member, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [color, setColor] = useState('#2563EB');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [compressInfo, setCompressInfo] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (member) {
      setName(member.name);
      setRole(member.role || '');
      setAvatarUrl(member.avatar_url || '');
      setColor(member.color || '#2563EB');
      setIsActive(Boolean(member.is_active));
    } else {
      setName('');
      setRole('Data Migration Consultant');
      setAvatarUrl('');
      setColor('#2563EB');
      setIsActive(true);
    }
    setCompressInfo('');
    setError('');
  }, [member, open]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Ukuran file gambar maksimal 10 MB');
      return;
    }
    setError('');
    setCompressInfo('Mengompres foto...');
    try {
      const { dataUrl, approxBytes } = await compressAvatarImage(file, 256, 0.8);
      setAvatarUrl(dataUrl);
      setCompressInfo(`Otomatis dikompres: ${formatBytes(file.size)} → ${formatBytes(approxBytes)}`);
    } catch (err: unknown) {
      setCompressInfo('');
      setError(err instanceof Error ? err.message : 'Gagal mengompres gambar');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nama member wajib diisi');
      return;
    }
    setError('');
    setConfirmOpen(true);
  };

  const executeSave = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave({
        name: name.trim(),
        role: role.trim(),
        avatar_url: avatarUrl.trim(),
        color,
        is_active: isActive ? 1 : 0,
      });
      setConfirmOpen(false);
      onClose();
    } catch (err: unknown) {
      setConfirmOpen(false);
      setError(err instanceof Error ? err.message : 'Gagal menyimpan member');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="text-lg font-semibold text-slate-900">
            {member ? 'Edit Team Member' : 'Tambah Team Member'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center gap-4">
            <Avatar src={avatarUrl} name={name || 'TM'} color={color} size="xl" />
            <div className="flex-1 space-y-1.5">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Foto
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarUrl('');
                    setCompressInfo('');
                  }}
                  className="ml-2 text-xs text-slate-500 hover:text-red-600"
                >
                  Reset
                </button>
              )}
              {compressInfo ? (
                <p className="text-[11px] font-medium text-emerald-600">{compressInfo}</p>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Foto otomatis di-resize (256×256) &amp; dikompres ringan saat upload
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">URL Foto (Opsional)</label>
            <input
              type="text"
              value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Komang Buda Artha"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Role / Jabatan</label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Contoh: Data Migration Consultant"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Warna Identitas</label>
            <div className="flex items-center gap-2 flex-wrap">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full transition-transform ${
                    color === c ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <div>
              <div className="text-sm font-medium text-slate-800">Status Member Aktif</div>
              <div className="text-xs text-slate-500">
                Jika nonaktif, member tidak tampil di Dashboard & Kalender
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsActive((v) => !v)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                isActive ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  isActive ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Member'}
            </button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={member ? 'Konfirmasi Edit Member' : 'Konfirmasi Tambah Member'}
        message={
          member
            ? `Simpan perubahan data member "${name.trim()}"?`
            : `Tambahkan team member baru "${name.trim()}"?`
        }
        confirmLabel={member ? 'Ya, Simpan Perubahan' : 'Ya, Tambahkan'}
        variant="primary"
        loading={saving}
        onConfirm={executeSave}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
