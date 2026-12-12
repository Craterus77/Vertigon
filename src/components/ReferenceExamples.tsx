import React from 'react';
import { ChevronRight } from 'lucide-react';
import { getPresetStemSamples } from '../data/presetSamples';

interface ReferenceExamplesProps {
  onOpenExample: (presetId: string) => void;
}

export const ReferenceExamples: React.FC<ReferenceExamplesProps> = ({ onOpenExample }) => {
  const presets = getPresetStemSamples().filter((p) => p.dataUrl);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Reference examples</h1>
        <p className="mt-1 text-[15px] text-slate-600">
          Graded stem cuts to compare your own against. Tap one to see how the app reads it.
        </p>
      </div>
      <ul className="space-y-3">
        {presets.map((preset) => (
          <li key={preset.id}>
            <button
              type="button"
              onClick={() => onOpenExample(preset.id)}
              className="w-full text-left bg-white border border-slate-200 rounded-2xl p-3 flex items-center gap-4 hover:border-brand-300 hover:bg-brand-50/40"
            >
              <img
                src={preset.dataUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover shrink-0 bg-slate-100"
              />
              <span className="flex-1 min-w-0">
                <span className="block text-base font-bold text-slate-900">{preset.name.split(':')[0]}</span>
                <span className="block text-sm text-slate-600 truncate">{preset.expectedDiagnosis.split('(')[0]}</span>
              </span>
              <span className="text-right shrink-0">
                <span className="block text-xs font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700">
                  Grade {preset.targetGrade}
                </span>
                <span className="block mt-1 font-mono text-[13px] font-bold text-brand-600">{preset.expectedVbi}% VBI</span>
              </span>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
