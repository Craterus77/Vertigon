import React from 'react';
import { Microscope, Download, Sparkles, Box } from 'lucide-react';

interface TopBarProps {
  activeTab: 'inspector' | 'batch' | 'epidemiology' | 'protocol';
  onSelectTab: (tab: 'inspector' | 'batch' | 'epidemiology' | 'protocol') => void;
  onExportSurvey: () => void;
  onOpenChamberModal?: () => void;
  hasBatchData: boolean;
  isAiReady: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onExportSurvey,
  onOpenChamberModal,
  hasBatchData,
  isAiReady
}) => {
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-6">
        {/* Zone 1: Single text element wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center text-white shadow-sm">
            <Microscope className="w-4 h-4" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CottonStem AI
          </span>
        </div>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-5 lg:gap-6 xl:gap-8 text-sm font-medium min-w-0">
          <button
            type="button"
            onClick={() => onSelectTab('inspector')}
            className={`whitespace-nowrap transition-colors pb-1 ${
              activeTab === 'inspector'
                ? 'text-emerald-700 border-b-2 border-emerald-600 font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Stem Inspector
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('batch')}
            className={`whitespace-nowrap transition-colors pb-1 ${
              activeTab === 'batch'
                ? 'text-emerald-700 border-b-2 border-emerald-600 font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Batch Survey
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('epidemiology')}
            className={`whitespace-nowrap transition-colors pb-1 ${
              activeTab === 'epidemiology'
                ? 'text-emerald-700 border-b-2 border-emerald-600 font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Field Epidemiology
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('protocol')}
            className={`whitespace-nowrap transition-colors pb-1 ${
              activeTab === 'protocol'
                ? 'text-emerald-700 border-b-2 border-emerald-600 font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Diagnostic Protocol
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-2 lg:gap-3 shrink-0">
          {onOpenChamberModal && (
            <button
              type="button"
              onClick={onOpenChamberModal}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg shadow-2xs transition-colors whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5 text-emerald-600" />
              <span>OptiDark Chamber (5200K)</span>
            </button>
          )}

          {hasBatchData && (
            <button
              type="button"
              onClick={onExportSurvey}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Export CSV</span>
            </button>
          )}

          {/* Status badge: full label only on very wide screens, icon-only otherwise */}
          <div
            title={isAiReady ? 'Gemini 3.8 Pathology Active' : 'Edge CV Mode Active'}
            aria-label={isAiReady ? 'Gemini 3.8 Pathology Active' : 'Edge CV Mode Active'}
            className="hidden sm:flex items-center gap-1.5 p-1.5 2xl:px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden 2xl:inline">{isAiReady ? 'Gemini 3.8 Pathology Active' : 'Edge CV Mode Active'}</span>
          </div>
        </div>
      </div>

      {/* Mobile Nav strip */}
      <div className="md:hidden flex items-center justify-around border-t border-slate-100 px-2 py-2 text-xs font-medium text-slate-600 bg-slate-50">
        <button
          type="button"
          onClick={() => onSelectTab('inspector')}
          className={`px-2.5 py-1 rounded ${activeTab === 'inspector' ? 'bg-white text-emerald-700 shadow-sm font-semibold' : ''}`}
        >
          Inspector
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('batch')}
          className={`px-2.5 py-1 rounded ${activeTab === 'batch' ? 'bg-white text-emerald-700 shadow-sm font-semibold' : ''}`}
        >
          Batch
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('epidemiology')}
          className={`px-2.5 py-1 rounded ${activeTab === 'epidemiology' ? 'bg-white text-emerald-700 shadow-sm font-semibold' : ''}`}
        >
          Analytics
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('protocol')}
          className={`px-2.5 py-1 rounded ${activeTab === 'protocol' ? 'bg-white text-emerald-700 shadow-sm font-semibold' : ''}`}
        >
          Protocol
        </button>
      </div>
    </header>
  );
};
