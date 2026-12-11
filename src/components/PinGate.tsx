import React, { useState } from 'react';
import { Lock, Eye, EyeOff, Layers, ShieldCheck, AlertCircle } from 'lucide-react';
import type { SessionRole } from '../types';

const SESSION_KEY = 'twt_pin_session_v2';
const LEGACY_SESSION_KEY = 'twt_pin_session_v1';
const MEMBER_PIN = (import.meta.env.VITE_APP_PIN || '').trim();
const ADMIN_PIN = (import.meta.env.VITE_ADMIN_PIN || '').trim();

export const isPinEnabled = MEMBER_PIN.length > 0 || ADMIN_PIN.length > 0;

function makeSessionToken(role: SessionRole, pin: string): string {
  try {
    return btoa(`twt-v2:${role}:${pin}`);
  } catch {
    return `twt-v2:${role}:${pin.length}`;
  }
}

export function getSessionRole(): SessionRole | null {
  if (!isPinEnabled) return 'admin';
  try {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (!stored) return null;
    if (ADMIN_PIN && stored === makeSessionToken('admin', ADMIN_PIN)) {
      return 'admin';
    }
    if (MEMBER_PIN && stored === makeSessionToken('member', MEMBER_PIN)) {
      return 'member';
    }
    return null;
  } catch {
    return null;
  }
}

export function lockSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(LEGACY_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

interface PinGateProps {
  onUnlocked: (role: SessionRole) => void;
}

export const PinGate: React.FC<PinGateProps> = ({ onUnlocked }) => {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const entered = pin.trim();

    let matchedRole: SessionRole | null = null;
    if (ADMIN_PIN && entered === ADMIN_PIN) {
      matchedRole = 'admin';
    } else if (MEMBER_PIN && entered === MEMBER_PIN) {
      matchedRole = 'member';
    }

    if (matchedRole) {
      try {
        const expectedPin = matchedRole === 'admin' ? ADMIN_PIN : MEMBER_PIN;
        sessionStorage.removeItem(LEGACY_SESSION_KEY);
        sessionStorage.removeItem(SESSION_KEY);
        sessionStorage.setItem(SESSION_KEY, makeSessionToken(matchedRole, expectedPin));
      } catch {
        // ignore
      }
      setError('');
      onUnlocked(matchedRole);
    } else {
      setError('PIN salah. Silakan masukkan PIN Team Member atau PIN Admin yang valid.');
      setPin('');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-blue-50/40 to-slate-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-xl border border-slate-200 w-full max-w-sm overflow-hidden">
        <div className="px-6 pt-8 pb-5 text-center">
          <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center mx-auto shadow-md mb-4">
            <Layers className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">TeamWork Tracker</h1>
          <p className="text-xs text-slate-500 mt-1">
            Masukkan <strong>PIN Team Member</strong> atau <strong>PIN Admin</strong> untuk masuk
          </p>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="px-6 pb-7 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">PIN Akses</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPin ? 'text' : 'password'}
                name="twt_access_pin"
                autoComplete="one-time-code"
                spellCheck={false}
                inputMode="numeric"
                autoFocus
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Masukkan PIN..."
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm font-medium tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                title={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            Masuk
          </button>

          <p className="text-[11px] text-center text-slate-400">
            PIN disimpan selama sesi browser ini aktif (tidak perlu input berulang).
          </p>
        </form>
      </div>
    </div>
  );
};
