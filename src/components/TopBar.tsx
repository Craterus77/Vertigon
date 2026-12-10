import React from 'react';
import { Microscope, Download, Box, Cloud, CloudOff, LogIn, LogOut } from 'lucide-react';
import { User } from 'firebase/auth';
import { PhoneSensorProfile } from '../types/chamber';

interface TopBarProps {
  activeTab: 'inspector' | 'batch' | 'epidemiology' | 'protocol';
  onSelectTab: (tab: 'inspector' | 'batch' | 'epidemiology' | 'protocol') => void;
  onExportSurvey: () => void;
  onOpenChamberModal?: () => void;
  hasBatchData: boolean;
  sensorProfile?: PhoneSensorProfile;
  user: User | null;
  authReady: boolean;
  pendingSyncCount: number;
  isSyncingCloud: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onExportSurvey,
  onOpenChamberModal,
  hasBatchData,
  sensorProfile,
  user,
  authReady,
  pendingSyncCount,
  isSyncingCloud,
  onSignIn,
  onSignOut
}) => {
  const isCalibrated = Boolean(sensorProfile?.isActive && sensorProfile.source === 'camera_measured');
  const shortName = user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'Scout';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-6">
        {/* Zone 1: Single text element wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center text-white shadow-sm">
            <Microscope className="w-4 h-4" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Vertigon
          </span>
        </div>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-5 lg:gap-6 xl:gap-8 text-sm font-medium min-w-0">
          <button
            type="button"
            onClick={() => onSelectTab('inspector')}
            className={`whitespace-nowrap transition-colors pb-1 ${
              activeTab === 'inspector'
                ? 'text-brand-600 border-b-2 border-brand-600 font-semibold'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            Stem Inspector
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('batch')}
            className={`whitespace-nowrap transition-colors pb-1 ${
              activeTab === 'batch'
                ? 'text-brand-600 border-b-2 border-brand-600 font-semibold'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            Central Vault &amp; Batch
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('epidemiology')}
            className={`whitespace-nowrap transition-colors pb-1 ${
              activeTab === 'epidemiology'
                ? 'text-brand-600 border-b-2 border-brand-600 font-semibold'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            Field Epidemiology
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('protocol')}
            className={`whitespace-nowrap transition-colors pb-1 ${
              activeTab === 'protocol'
                ? 'text-brand-600 border-b-2 border-brand-600 font-semibold'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            Diagnostic Protocol
          </button>
        </nav>

        {/* Zone 3: Primary actions + Cloud Database Sign-In */}
        <div className="flex items-center gap-2 lg:gap-2.5 shrink-0">
          {onOpenChamberModal && (
            <button
              type="button"
              onClick={onOpenChamberModal}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-brand-50 hover:border-brand-200 border border-slate-200 rounded-lg shadow-2xs transition-colors whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5 text-brand-600" />
              <span>
                {isCalibrated
                  ? `OptiDark (${sensorProfile!.colorTempKelvin}K)`
                  : 'OptiDark Chamber'}
              </span>
            </button>
          )}

          {hasBatchData && (
            <button
              type="button"
              onClick={onExportSurvey}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-brand-50 hover:text-brand-700 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden lg:inline">Export CSV</span>
            </button>
          )}

          {authReady && (
            user ? (
              <div className="flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-brand-50 border border-brand-200 text-xs font-semibold text-brand-800 whitespace-nowrap">
                <Cloud className={`w-3.5 h-3.5 text-brand-600 ${isSyncingCloud ? 'animate-pulse' : ''}`} />
                <span className="max-w-[90px] truncate">{shortName}</span>
                {pendingSyncCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                    {pendingSyncCount}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  title="Sign out of Central Database"
                  className="p-1 text-brand-600 hover:text-brand-900 hover:bg-brand-100 rounded transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-lg shadow-xs transition-colors whitespace-nowrap"
              >
                {pendingSyncCount > 0 ? (
                  <CloudOff className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <LogIn className="w-3.5 h-3.5" />
                )}
                <span>Sign In · Cloud DB</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Mobile Nav strip */}
      <div className="md:hidden flex items-center justify-around border-t border-slate-100 px-2 py-2 text-xs font-medium text-slate-600 bg-brand-50/40">
        <button
          type="button"
          onClick={() => onSelectTab('inspector')}
          className={`px-2.5 py-1 rounded ${activeTab === 'inspector' ? 'bg-white text-brand-600 shadow-sm font-semibold' : ''}`}
        >
          Inspector
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('batch')}
          className={`px-2.5 py-1 rounded ${activeTab === 'batch' ? 'bg-white text-brand-600 shadow-sm font-semibold' : ''}`}
        >
          Cloud Vault
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('epidemiology')}
          className={`px-2.5 py-1 rounded ${activeTab === 'epidemiology' ? 'bg-white text-brand-600 shadow-sm font-semibold' : ''}`}
        >
          Analytics
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('protocol')}
          className={`px-2.5 py-1 rounded ${activeTab === 'protocol' ? 'bg-white text-brand-600 shadow-sm font-semibold' : ''}`}
        >
          Protocol
        </button>
      </div>
    </header>
  );
};
