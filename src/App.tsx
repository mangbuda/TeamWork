import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  BarChart3,
  Users,
  Building2,
  Layers,
  Upload,
  Download,
  Lock,
} from 'lucide-react';
import { api } from './api';
import type { Client, Member } from './types';
import { MonthlyDashboard } from './pages/MonthlyDashboard';
import { YearlyDashboard } from './pages/YearlyDashboard';
import { CalendarPage } from './pages/CalendarPage';
import { TeamPage } from './pages/TeamPage';
import { ClientsPage } from './pages/ClientsPage';
import { UploadCsvModal } from './components/UploadCsvModal';
import { ExportCsvModal } from './components/ExportCsvModal';
import { PinGate, isPinEnabled, isSessionUnlocked, lockSession } from './components/PinGate';

type Tab = 'monthly' | 'calendar' | 'yearly' | 'team' | 'clients';

const NAV_ITEMS: Array<{ id: Tab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'monthly', label: 'Dashboard Bulanan', icon: LayoutDashboard },
  { id: 'calendar', label: 'Kalender Tim', icon: CalendarDays },
  { id: 'yearly', label: 'Dashboard Tahunan', icon: BarChart3 },
  { id: 'team', label: 'Team Members', icon: Users },
  { id: 'clients', label: 'Daftar Client', icon: Building2 },
];

export function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isSessionUnlocked());
  const [activeTab, setActiveTab] = useState<Tab>('monthly');
  const [members, setMembers] = useState<Member[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const refreshShared = useCallback(async () => {
    const [m, c] = await Promise.all([api.getMembers(false), api.getClients()]);
    setMembers(m);
    setClients(c);
  }, []);

  useEffect(() => {
    if (unlocked) {
      refreshShared();
    }
  }, [unlocked, refreshShared]);

  if (!unlocked) {
    return <PinGate onUnlocked={() => setUnlocked(true)} />;
  }

  const handleUploaded = async () => {
    await refreshShared();
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 leading-tight">TeamWork Tracker</div>
              <div className="text-[11px] text-slate-500 leading-tight">Internal Team Planner</div>
            </div>
          </div>

          <nav className="flex items-center gap-1 overflow-x-auto py-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 text-xs sm:text-sm font-semibold shadow-2xs whitespace-nowrap transition-colors"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap transition-colors"
            >
              <Upload className="w-4 h-4" />
              Upload CSV
            </button>
            {isPinEnabled && (
              <button
                type="button"
                onClick={() => {
                  lockSession();
                  setUnlocked(false);
                }}
                title="Kunci sesi (minta PIN lagi)"
                className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'monthly' && <MonthlyDashboard key={`m-${refreshKey}`} clients={clients} />}
        {activeTab === 'calendar' && (
          <CalendarPage
            key={`c-${refreshKey}`}
            clients={clients}
            onOpenUpload={() => setUploadOpen(true)}
            onOpenExport={() => setExportOpen(true)}
          />
        )}
        {activeTab === 'yearly' && <YearlyDashboard key={`y-${refreshKey}`} clients={clients} />}
        {activeTab === 'team' && <TeamPage members={members} onRefresh={refreshShared} />}
        {activeTab === 'clients' && <ClientsPage clients={clients} onRefresh={refreshShared} />}
      </main>

      <UploadCsvModal
        open={uploadOpen}
        members={members}
        clients={clients}
        onClose={() => setUploadOpen(false)}
        onUploaded={handleUploaded}
      />

      <ExportCsvModal
        open={exportOpen}
        members={members}
        clients={clients}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}

export default App;
