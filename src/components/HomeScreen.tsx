import React from 'react';
import { BarChart3, BookOpen, Box, Camera, ChevronRight, CircleDot, Images, Upload, UserRound } from 'lucide-react';
import { User } from 'firebase/auth';
import { StatusChips } from './AppHeader';

export type HomeDestination = 'library' | 'summary' | 'protocol' | 'chamber' | 'examples' | 'account';

interface HomeScreenProps {
  user: User | null;
  isCalibrated: boolean;
  isSyncingCloud: boolean;
  pendingSyncCount: number;
  savedCount: number;
  onTakePhoto: () => void;
  onUploadPhoto: () => void;
  onOpen: (destination: HomeDestination) => void;
}

interface Tile {
  id: HomeDestination;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  warn?: boolean;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  user,
  isCalibrated,
  isSyncingCloud,
  pendingSyncCount,
  savedCount,
  onTakePhoto,
  onUploadPhoto,
  onOpen
}) => {
  const tiles: Tile[] = [
    {
      id: 'library',
      title: 'My stem cuts',
      subtitle: savedCount > 0 ? `${savedCount} saved. Search and export` : 'Saved cuts, search, export',
      icon: <Images className="w-7 h-7" />
    },
    { id: 'summary', title: 'Field summary', subtitle: 'Grades and patterns by block', icon: <BarChart3 className="w-7 h-7" /> },
    { id: 'protocol', title: 'How to sample', subtitle: 'Protocol, cut heights and grade guide', icon: <BookOpen className="w-7 h-7" /> },
    {
      id: 'chamber',
      title: 'Chamber set-up',
      subtitle: isCalibrated ? 'Calibrated. Tap to redo' : 'Required before first photo',
      icon: <Box className="w-7 h-7" />,
      warn: !isCalibrated
    },
    { id: 'examples', title: 'Reference examples', subtitle: 'Graded cuts to compare against', icon: <CircleDot className="w-7 h-7" /> },
    { id: 'account', title: 'Account and sync', subtitle: 'Sign in, shared database, phone folder', icon: <UserRound className="w-7 h-7" /> }
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-7">
      <StatusChips
        user={user}
        isCalibrated={isCalibrated}
        isSyncingCloud={isSyncingCloud}
        pendingSyncCount={pendingSyncCount}
        onOpenAccount={() => onOpen('account')}
        onOpenChamber={() => onOpen('chamber')}
      />

      <section className="bg-brand-600 text-white rounded-3xl p-5 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">Check a stem cut</h1>
          <p className="mt-1.5 text-[15px] sm:text-[17px] text-brand-200">Photo, two details, result. About a minute.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onTakePhoto}
            className="h-14 px-7 rounded-2xl bg-white text-brand-600 text-[17px] font-bold inline-flex items-center justify-center gap-2.5 hover:bg-brand-50"
          >
            <Camera className="w-6 h-6" />
            <span>Take photo</span>
          </button>
          <button
            type="button"
            onClick={onUploadPhoto}
            className="h-12 sm:h-14 px-6 rounded-2xl border border-brand-400 text-white text-[15px] sm:text-base font-semibold inline-flex items-center justify-center gap-2 hover:bg-brand-700"
          >
            <Upload className="w-5 h-5" />
            <span>Upload photo instead</span>
          </button>
        </div>
      </section>

      <div>
        <h2 className="text-xs font-bold tracking-[0.12em] text-slate-600 mb-3">CONTENTS</h2>
        <nav aria-label="Contents" className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {tiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => onOpen(tile.id)}
              className={`text-left rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row gap-2.5 sm:gap-3.5 min-h-[116px] transition-colors ${
                tile.warn
                  ? 'bg-orange-50 border-2 border-orange-400 hover:bg-orange-100'
                  : 'bg-white border border-slate-200 hover:border-brand-300 hover:bg-brand-50/40'
              }`}
            >
              <span className={tile.warn ? 'text-orange-800' : 'text-brand-600'}>{tile.icon}</span>
              <span className="min-w-0">
                <span className="block text-base sm:text-[17px] font-bold text-slate-900 leading-snug">{tile.title}</span>
                <span className={`block text-[13px] sm:text-sm leading-snug ${tile.warn ? 'text-orange-800 font-semibold' : 'text-slate-600'}`}>
                  {tile.subtitle}
                </span>
              </span>
              <ChevronRight className="hidden sm:block w-5 h-5 text-slate-400 ml-auto self-center shrink-0" />
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
};
