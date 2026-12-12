import React from 'react';
import { Cloud, CloudOff, FolderOpen, HardDriveDownload, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { User } from 'firebase/auth';
import { supportsLocalDirectoryPicker } from '../utils/localPhotoDrive';

interface AccountScreenProps {
  user: User | null;
  authReady: boolean;
  isSyncingCloud: boolean;
  pendingSyncCount: number;
  cloudNotice: string | null;
  autoSaveLocal: boolean;
  localFolderName: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncPending: () => void;
  onToggleAutoSaveLocal: (enabled: boolean) => void;
  onPickLocalFolder: () => void;
}

export const AccountScreen: React.FC<AccountScreenProps> = ({
  user,
  authReady,
  isSyncingCloud,
  pendingSyncCount,
  cloudNotice,
  autoSaveLocal,
  localFolderName,
  onSignIn,
  onSignOut,
  onSyncPending,
  onToggleAutoSaveLocal,
  onPickLocalFolder
}) => {
  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900">Account and sync</h1>

      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          {user ? <Cloud className="w-6 h-6 text-brand-600 shrink-0" /> : <CloudOff className="w-6 h-6 text-orange-600 shrink-0" />}
          <div>
            <h2 className="text-base font-bold text-slate-900">Shared database</h2>
            <p className="text-sm text-slate-600">
              {!authReady
                ? 'Checking sign-in...'
                : user
                ? `Signed in as ${user.displayName || user.email}. New cuts upload automatically.`
                : 'Sign in to share your cuts with the team and see approved team cuts. Cuts are always kept on this device.'}
            </p>
          </div>
        </div>

        {cloudNotice && (
          <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{cloudNotice}</p>
        )}

        {user && pendingSyncCount > 0 && (
          <button
            type="button"
            onClick={onSyncPending}
            disabled={isSyncingCloud}
            className="h-12 w-full rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-[15px] font-bold inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncingCloud ? 'animate-spin' : ''}`} />
            <span>Upload {pendingSyncCount} waiting cut{pendingSyncCount === 1 ? '' : 's'}</span>
          </button>
        )}

        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            className="h-12 w-full rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] font-bold inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="h-12 w-full rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-[15px] font-bold inline-flex items-center justify-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign in</span>
          </button>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <HardDriveDownload className="w-6 h-6 text-brand-600 shrink-0" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Copy photos to this phone</h2>
            <p className="text-sm text-slate-600">
              {autoSaveLocal
                ? localFolderName
                  ? `Every photo is copied into the folder "${localFolderName}".`
                  : 'Every photo you take or upload is copied to this device.'
                : 'Off. You can still save a single photo from Advanced on the result screen.'}
            </p>
          </div>
        </div>
        <label className="flex items-center justify-between gap-3 min-h-12 text-[15px] font-semibold text-slate-900 cursor-pointer">
          <span>Copy every photo automatically</span>
          <input
            type="checkbox"
            checked={autoSaveLocal}
            onChange={(e) => onToggleAutoSaveLocal(e.target.checked)}
            className="w-6 h-6 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
          />
        </label>
        {supportsLocalDirectoryPicker() && (
          <button
            type="button"
            onClick={onPickLocalFolder}
            className="h-12 w-full rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] font-semibold inline-flex items-center justify-center gap-2"
          >
            <FolderOpen className="w-4 h-4 text-brand-600" />
            <span>{localFolderName ? 'Change folder' : 'Choose a folder'}</span>
          </button>
        )}
      </section>
    </div>
  );
};
