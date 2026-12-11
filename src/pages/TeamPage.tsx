import React, { useState } from 'react';
import { Plus, Pencil, Trash2, UserCheck, UserX, Info, ShieldCheck, Lock } from 'lucide-react';
import { api } from '../api';
import type { Member } from '../types';
import { Avatar } from '../components/Avatar';
import { MemberModal } from '../components/MemberModal';
import { ConfirmDialog, type ConfirmVariant } from '../components/ConfirmDialog';

interface TeamPageProps {
  members: Member[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
}

export const TeamPage: React.FC<TeamPageProps> = ({ members, isAdmin, onRefresh }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    variant: ConfirmVariant;
    action: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const handleSave = async (data: Partial<Member>) => {
    if (editing) {
      await api.updateMember(editing.id, data);
    } else {
      await api.createMember(data);
    }
    await onRefresh();
  };

  const handleToggleActive = (m: Member) => {
    const nextActive = m.is_active ? 0 : 1;
    setConfirmState({
      title: nextActive ? 'Konfirmasi Aktifkan Member' : 'Konfirmasi Nonaktifkan Member',
      message: nextActive
        ? `Aktifkan kembali "${m.name}"? Member ini akan tampil lagi di Dashboard & Kalender.`
        : `Nonaktifkan "${m.name}"? Member ini akan disembunyikan dari Dashboard & Kalender.`,
      confirmLabel: nextActive ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan',
      variant: 'warning',
      action: async () => {
        await api.updateMember(m.id, { is_active: nextActive });
        await onRefresh();
      },
    });
  };

  const handleDelete = (m: Member) => {
    setConfirmState({
      title: 'Konfirmasi Hapus Member',
      message: `Hapus member "${m.name}"?\nSemua task milik member ini juga akan ikut terhapus secara permanen.`,
      confirmLabel: 'Ya, Hapus Member',
      variant: 'danger',
      action: async () => {
        await api.deleteMember(m.id);
        await onRefresh();
      },
    });
  };

  const runConfirmed = async () => {
    if (!confirmState) return;
    setConfirmLoading(true);
    try {
      await confirmState.action();
    } finally {
      setConfirmLoading(false);
      setConfirmState(null);
    }
  };

  const activeCount = members.filter((m) => m.is_active === 1).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Team Members</h1>
          <p className="text-sm text-slate-500">
            Kelola anggota tim, foto profil, dan status keaktifan ({activeCount} aktif dari {members.length} total)
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs self-start"
        >
          <Plus className="w-4 h-4" />
          Tambah Member
        </button>
      </div>

      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <span>
          Member dengan status <strong>Nonaktif</strong> secara otomatis disembunyikan dari halaman{' '}
          <strong>Dashboard Bulanan</strong>, <strong>Dashboard Tahunan</strong>, dan{' '}
          <strong>Kalender</strong>, namun riwayat datanya tetap tersimpan aman.
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {members.map((m) => {
          const active = m.is_active === 1;
          const memberIsAdmin = Number(m.is_admin ?? 0) === 1;
          const lockedForCurrentUser = memberIsAdmin && !isAdmin;
          return (
            <div
              key={m.id}
              className={`bg-white rounded-2xl border p-5 shadow-2xs transition-all ${
                active ? 'border-slate-200' : 'border-slate-200 bg-slate-50/70 opacity-75'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar src={m.avatar_url} name={m.name} color={m.color} size="xl" />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 truncate">{m.name}</h3>
                    <p className="text-xs text-slate-500 truncate">{m.role || 'Team Member'}</p>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {active ? <UserCheck className="w-3 h-3" /> : <UserX className="w-3 h-3" />}
                        {active ? 'Aktif' : 'Nonaktif'}
                      </span>
                      {memberIsAdmin && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                          <ShieldCheck className="w-3 h-3" />
                          Admin
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100">
                {lockedForCurrentUser ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 italic">
                    <Lock className="w-3.5 h-3.5" />
                    Dikelola oleh Admin
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(m)}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                        active
                          ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {active ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(m);
                          setModalOpen(true);
                        }}
                        className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                        title="Edit member"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(m)}
                        className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                        title="Hapus member"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <MemberModal
        open={modalOpen}
        member={editing}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        loading={confirmLoading}
        onConfirm={runConfirmed}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
};
