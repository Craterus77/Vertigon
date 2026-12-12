import React from 'react';
import { Home, Microscope, UserRound } from 'lucide-react';
import { User } from 'firebase/auth';

interface AppHeaderProps {
  showHome: boolean;
  onGoHome: () => void;
  onOpenAccount: () => void;
  user: User | null;
  isCalibrated: boolean;
  isSyncingCloud: boolean;
  pendingSyncCount: number;
}

/** Shared status chips: sign-in/sync state and chamber calibration state. */
export const StatusChips: React.FC<{
  user: User | null;
  isCalibrated: boolean;
  isSyncingCloud: boolean;
  pendingSyncCount: number;
  onOpenAccount: () => void;
  onOpenChamber?: () => void;
}> = ({ user, isCalibrated, isSyncingCloud, pendingSyncCount, onOpenAccount, onOpenChamber }) => {
  const syncLabel = !user
    ? 'Not signed in'
    : isSyncingCloud
    ? 'Signed in, syncing'
    : pendingSyncCount > 0
    ? `Signed in, ${pendingSyncCount} to sync`
    : 'Signed in, synced';

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={onOpenAccount}
        className={`text-[13px] font-semibold px-3 py-1.5 rounded-full ${
          user ? 'bg-green-100 text-green-800' : 'bg-slate-200 text-slate-700'
        }`}
      >
        {syncLabel}
      </button>
      {onOpenChamber && (
        <button
          type="button"
          onClick={onOpenChamber}
          className={`text-[13px] font-semibold px-3 py-1.5 rounded-full ${
            isCalibrated ? 'bg-green-100 text-green-800' : 'bg-orange-100 text-orange-800'
          }`}
        >
          {isCalibrated ? 'Chamber calibrated' : 'Chamber not calibrated'}
        </button>
      )}
    </div>
  );
};

export const AppHeader: React.FC<AppHeaderProps> = ({ showHome, onGoHome, onOpenAccount, user }) => {
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {showHome ? (
          <button
            type="button"
            onClick={onGoHome}
            className="h-11 -ml-2 px-2 inline-flex items-center gap-2 rounded-xl text-[15px] font-semibold text-brand-600 hover:bg-brand-50"
          >
            <Home className="w-5 h-5" />
            <span>Home</span>
          </button>
        ) : (
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-brand-600 flex items-center justify-center text-white">
              <Microscope className="w-5 h-5" />
            </div>
            <span className="text-[22px] font-extrabold tracking-tight text-slate-900">Vertigon</span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenAccount}
          aria-label="Account and sync"
          className="w-11 h-11 rounded-full bg-brand-100 hover:bg-brand-200 flex items-center justify-center text-brand-600 overflow-hidden"
        >
          {user?.photoURL ? (
            <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          ) : (
            <UserRound className="w-5 h-5" />
          )}
        </button>
      </div>
    </header>
  );
};
