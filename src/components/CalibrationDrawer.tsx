import React from 'react';
import { Sliders, RotateCcw, Sun, Cloud, Sparkles, Layers } from 'lucide-react';
import { CvCalibrationConfig } from '../types/stem';
import { DEFAULT_CALIBRATION } from '../utils/stemCvEngine';

interface CalibrationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  config: CvCalibrationConfig;
  onChangeConfig: (newConfig: CvCalibrationConfig) => void;
}

export const CalibrationDrawer: React.FC<CalibrationDrawerProps> = ({
  isOpen,
  onClose,
  config,
  onChangeConfig
}) => {
  if (!isOpen) return null;

  const applyPreset = (presetName: string) => {
    switch (presetName) {
      case 'sun':
        onChangeConfig({
          ...DEFAULT_CALIBRATION,
          sensitivity: 0.92,
          lumaDarknessCutoff: 50,
          minSaturation: 42
        });
        break;
      case 'shade':
        onChangeConfig({
          ...DEFAULT_CALIBRATION,
          sensitivity: 1.12,
          lumaDarknessCutoff: 60,
          minSaturation: 30
        });
        break;
      case 'woody':
        onChangeConfig({
          ...DEFAULT_CALIBRATION,
          sensitivity: 1.05,
          lumaDarknessCutoff: 56,
          xylemOuterRatio: 0.85,
          xylemInnerRatio: 0.18
        });
        break;
      default:
        onChangeConfig(DEFAULT_CALIBRATION);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900">Computer Vision Calibration</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md text-sm"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 flex-1 overflow-y-auto text-sm">
          {/* Presets */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Lighting & Phenotype Presets
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyPreset('default')}
                className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 hover:border-emerald-500 text-xs font-medium text-slate-700 hover:bg-emerald-50/50 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                <span>Default Balanced</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('sun')}
                className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 hover:border-emerald-500 text-xs font-medium text-slate-700 hover:bg-emerald-50/50 transition-colors"
              >
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span>Direct Sunlight</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('shade')}
                className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 hover:border-emerald-500 text-xs font-medium text-slate-700 hover:bg-emerald-50/50 transition-colors"
              >
                <Cloud className="w-3.5 h-3.5 text-blue-500" />
                <span>Canopy Shade</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('woody')}
                className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 hover:border-emerald-500 text-xs font-medium text-slate-700 hover:bg-emerald-50/50 transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-orange-600" />
                <span>Woody Late-Season</span>
              </button>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Color & Darkness Sliders */}
          <div className="space-y-4">
            <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Necrotic Tissue Sensitivity
            </h4>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">Discoloration Sensitivity</span>
                <span className="font-mono text-slate-900 font-semibold">{config.sensitivity.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.6"
                max="1.6"
                step="0.05"
                value={config.sensitivity}
                onChange={(e) => onChangeConfig({ ...config, sensitivity: parseFloat(e.target.value) })}
                className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Higher sensitivity detects lighter olive/tan flecks; lower ignores blade cut shadows.
              </p>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">L* Luminance Cutoff (0–100)</span>
                <span className="font-mono text-slate-900 font-semibold">{config.lumaDarknessCutoff}</span>
              </div>
              <input
                type="range"
                min="35"
                max="75"
                step="1"
                value={config.lumaDarknessCutoff}
                onChange={(e) => onChangeConfig({ ...config, lumaDarknessCutoff: parseInt(e.target.value, 10) })}
                className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                CIELAB L* threshold below which xylem tissue is evaluated as necrotic staining.
              </p>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">Minimum Saturation (HSV)</span>
                <span className="font-mono text-slate-900 font-semibold">{config.minSaturation}</span>
              </div>
              <input
                type="range"
                min="15"
                max="80"
                step="1"
                value={config.minSaturation}
                onChange={(e) => onChangeConfig({ ...config, minSaturation: parseInt(e.target.value, 10) })}
                className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Filters out clean creamy-white/ivory healthy pith and xylem.
              </p>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Morphological Ring Bounds */}
          <div className="space-y-4">
            <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Anatomical Ring Boundaries
            </h4>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">Pith Core Exclusion Radius</span>
                <span className="font-mono text-slate-900 font-semibold">
                  {(config.xylemInnerRatio * 100).toFixed(0)}%
                </span>
              </div>
              <input
                type="range"
                min="0.10"
                max="0.35"
                step="0.01"
                value={config.xylemInnerRatio}
                onChange={(e) => onChangeConfig({ ...config, xylemInnerRatio: parseFloat(e.target.value) })}
                className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Protects the central non-vascular pith from skewing the Xylem Browning Index.
              </p>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">Outer Cortex / Bark Boundary</span>
                <span className="font-mono text-slate-900 font-semibold">
                  {(config.xylemOuterRatio * 100).toFixed(0)}%
                </span>
              </div>
              <input
                type="range"
                min="0.75"
                max="0.95"
                step="0.01"
                value={config.xylemOuterRatio}
                onChange={(e) => onChangeConfig({ ...config, xylemOuterRatio: parseFloat(e.target.value) })}
                className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Excludes the outermost pigmented bark / periderm layer.
              </p>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">Measured Stem Diameter (Optional)</span>
                <span className="font-mono text-slate-900 font-semibold">
                  {config.referenceDiameterMm ? `${config.referenceDiameterMm.toFixed(1)} mm` : 'Assumed 14.0 mm'}
                </span>
              </div>
              <input
                type="number"
                min="4"
                max="40"
                step="0.5"
                placeholder="Assumed 14.0 mm (enter caliper mm)"
                value={config.referenceDiameterMm ?? ''}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  onChangeConfig({
                    ...config,
                    referenceDiameterMm: !isNaN(val) && val > 0 ? val : undefined
                  });
                }}
                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 text-xs text-slate-900 font-mono"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Leave blank to compute assumed-scale estimates (14.0 mm baseline), or enter caliper/collet diameter for calibrated mm² area.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChangeConfig(DEFAULT_CALIBRATION)}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Standard</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors"
          >
            Apply & Close
          </button>
        </div>
      </div>
    </div>
  );
};
