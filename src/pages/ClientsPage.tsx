import React, { useState } from 'react';
import { Plus, Pencil, Trash2, Building2 } from 'lucide-react';
import { api } from '../api';
import type { Client } from '../types';
import { ClientModal } from '../components/ClientModal';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface ClientsPageProps {
  clients: Client[];
  onRefresh: () => Promise<void>;
}

export const ClientsPage: React.FC<ClientsPageProps> = ({ clients, onRefresh }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleSave = async (data: Partial<Client>) => {
    if (editing) {
      await api.updateClient(editing.id, data);
    } else {
      await api.createClient(data);
    }
    await onRefresh();
  };

  const executeDelete = async () => {
    if (!deletingClient) return;
    setDeleting(true);
    try {
      await api.deleteClient(deletingClient.id);
      await onRefresh();
    } finally {
      setDeleting(false);
      setDeletingClient(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daftar Client</h1>
          <p className="text-sm text-slate-500">
            Kelola list client untuk mengelompokkan task pekerjaan tim ({clients.length} client)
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
          Tambah Client
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {clients.map((c) => (
          <div
            key={c.id}
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-xs"
                    style={{ backgroundColor: c.color }}
                  >
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 truncate">{c.name}</h3>
                    <span
                      className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold text-white mt-0.5"
                      style={{ backgroundColor: c.color }}
                    >
                      {c.code || c.name}
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-500 mt-3 min-h-[32px]">
                {c.description || 'Tidak ada keterangan tambahan.'}
              </p>
            </div>

            <div className="flex items-center justify-between pt-3 mt-4 border-t border-slate-100">
              <span className="text-xs font-medium text-slate-500">
                {c.task_count ?? 0} task tercatat
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(c);
                    setModalOpen(true);
                  }}
                  className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                  title="Edit client"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingClient(c)}
                  className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                  title="Hapus client"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <ClientModal
        open={modalOpen}
        client={editing}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={Boolean(deletingClient)}
        title="Konfirmasi Hapus Client"
        message={`Hapus client "${deletingClient?.name || ''}"?\nTask yang terkait akan tetap tersimpan tanpa label client.`}
        confirmLabel="Ya, Hapus Client"
        variant="danger"
        loading={deleting}
        onConfirm={executeDelete}
        onCancel={() => setDeletingClient(null)}
      />
    </div>
  );
};
