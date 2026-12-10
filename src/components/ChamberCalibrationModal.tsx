import React, { useState, useRef, useEffect } from 'react';
import {
  Box,
  Camera,
  Sun,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Download,
  Copy,
  Check,
  FileCode,
  Sliders,
  X,
  AlertCircle,
  Lightbulb
} from 'lucide-react';
import { PhoneSensorProfile, CHAMBER_SPECIFICATIONS, DEFAULT_SENSOR_PROFILE } from '../types/chamber';

interface ChamberCalibrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeProfile: PhoneSensorProfile;
  onSaveProfile: (profile: PhoneSensorProfile) => void;
}

export const ChamberCalibrationModal: React.FC<ChamberCalibrationModalProps> = ({
  isOpen,
  onClose,
  activeProfile,
  onSaveProfile
}) => {
  const [activeTab, setActiveTab] = useState<'calibrate' | 'chamber_blueprint' | 'protocol'>('calibrate');
  const [copiedCode, setCopiedCode] = useState(false);

  // Calibration state
  const [isCapturingWhite, setIsCapturingWhite] = useState(false);
  const [calibratedSuccessfully, setCalibratedSuccessfully] = useState(false);
  const [currentWhitePoint, setCurrentWhitePoint] = useState<[number, number, number]>(activeProfile.whitePointRgb);
  const [currentGains, setCurrentGains] = useState<[number, number, number]>(activeProfile.gainMultipliers);
  const [colorTemp, setColorTemp] = useState<number>(activeProfile.colorTempKelvin);
  const [uniformity, setUniformity] = useState<number>(activeProfile.luxUniformityScore);
  const [deviceName, setDeviceName] = useState<string>(activeProfile.deviceName);

  // Sync modal readouts whenever activeProfile or open state changes
  useEffect(() => {
    if (isOpen) {
      setCurrentWhitePoint(activeProfile.whitePointRgb);
      setCurrentGains(activeProfile.gainMultipliers);
      setColorTemp(activeProfile.colorTempKelvin);
      setUniformity(activeProfile.luxUniformityScore);
      setDeviceName(activeProfile.deviceName);
    }
  }, [activeProfile, isOpen]);

  // Camera video ref for live calibration
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Init camera when calibrate tab is active
  useEffect(() => {
    if (!isOpen || activeTab !== 'calibrate') {
      if (cameraStream) {
        cameraStream.getTracks().forEach((track) => track.stop());
        setCameraStream(null);
      }
      return;
    }

    let active = true;
    setCameraError(null);
    navigator.mediaDevices
      ?.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 1280 }
        }
      })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setCameraStream(stream);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
      })
      .catch((err) => {
        console.warn('Camera sensor error in calibration:', err);
        setCameraError('Live camera unavailable. Real calibration requires camera access; preview mode will remain inactive.');
      });

    return () => {
      active = false;
      if (cameraStream) {
        cameraStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const hasLiveCamera = Boolean(cameraStream && videoRef.current && videoRef.current.videoWidth > 0);

  // Run White Disc Calibration Sampling (real camera vs explicit non-applied simulated preview)
  const handlePerformWhiteCalibration = () => {
    setIsCapturingWhite(true);

    setTimeout(() => {
      let r = 246;
      let g = 248;
      let b = 244;
      let measuredUniformity = 0;
      let measuredFromCamera = false;

      // If live camera is available, sample real pixels from center 120x120 ROI
      if (videoRef.current && videoRef.current.videoWidth > 0) {
        try {
          const video = videoRef.current;
          const canvas = document.createElement('canvas');
          canvas.width = 120;
          canvas.height = 120;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const sx = Math.max(0, (video.videoWidth - 120) / 2);
            const sy = Math.max(0, (video.videoHeight - 120) / 2);
            ctx.drawImage(video, sx, sy, 120, 120, 0, 0, 120, 120);
            const imgData = ctx.getImageData(0, 0, 120, 120).data;

            let sumR = 0;
            let sumG = 0;
            let sumB = 0;
            let sumLum = 0;
            let sumLumSq = 0;
            let count = 0;

            for (let i = 0; i < imgData.length; i += 4) {
              const pr = imgData[i];
              const pg = imgData[i + 1];
              const pb = imgData[i + 2];
              const lum = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
              sumR += pr;
              sumG += pg;
              sumB += pb;
              sumLum += lum;
              sumLumSq += lum * lum;
              count++;
            }

            if (count > 0) {
              r = Math.min(254, Math.max(80, Math.round(sumR / count)));
              g = Math.min(254, Math.max(80, Math.round(sumG / count)));
              b = Math.min(254, Math.max(80, Math.round(sumB / count)));
              const meanLum = sumLum / count;
              const variance = Math.max(0, sumLumSq / count - meanLum * meanLum);
              const stdDev = Math.sqrt(variance);
              measuredUniformity =
                meanLum > 1 ? Math.round(Math.max(0, Math.min(100, (1 - stdDev / meanLum) * 100)) * 10) / 10 : 0;
              measuredFromCamera = true;
            }
          }
        } catch (e) {
          console.warn('Canvas sample error:', e);
        }
      }

      const whitePoint: [number, number, number] = [r, g, b];
      const maxVal = Math.max(r, g, b);
      const gainR = Math.round((maxVal / r) * 1000) / 1000;
      const gainG = Math.round((maxVal / g) * 1000) / 1000;
      const gainB = Math.round((maxVal / b) * 1000) / 1000;

      // Calculate approximate CCT Kelvin using chromaticity coordinates
      const X = r * 0.4124 + g * 0.3576 + b * 0.1805;
      const Y = r * 0.2126 + g * 0.7152 + b * 0.0722;
      const Z = r * 0.0193 + g * 0.1192 + b * 0.9505;
      const sumXYZ = X + Y + Z || 1;
      const x = X / sumXYZ;
      const yCoord = Y / sumXYZ;
      const denom = 0.1858 - yCoord;
      const n = Math.abs(denom) > 1e-4 ? (x - 0.3320) / denom : 0;
      const cct = Math.round(449 * Math.pow(n, 3) + 3525 * Math.pow(n, 2) + 6823.3 * n + 5520.33);
      const clampedCct = Math.max(3800, Math.min(6800, isNaN(cct) ? 5500 : cct));

      setCurrentWhitePoint(whitePoint);
      setCurrentGains([gainR, gainG, gainB]);
      setColorTemp(clampedCct);
      setUniformity(measuredUniformity);

      const newProfile: PhoneSensorProfile = {
        id: measuredFromCamera ? `profile-${Date.now()}` : 'simulated-preview',
        deviceName: measuredFromCamera
          ? 'Camera-Measured White Disc Profile (OptiDark)'
          : 'Simulated Reference Preview (Not Applied to CV)',
        whitePointRgb: whitePoint,
        gainMultipliers: [gainR, gainG, gainB],
        colorTempKelvin: clampedCct,
        luxUniformityScore: measuredUniformity,
        chamberType: 'standard_35mm',
        calibratedAt: new Date().toISOString(),
        source: measuredFromCamera ? 'camera_measured' : 'simulated_preview',
        isActive: measuredFromCamera
      };

      onSaveProfile(newProfile);
      setIsCapturingWhite(false);
      setCalibratedSuccessfully(true);
      setTimeout(() => setCalibratedSuccessfully(false), 4000);
    }, 600);
  };

  const handleResetToUnity = () => {
    setCurrentWhitePoint(DEFAULT_SENSOR_PROFILE.whitePointRgb);
    setCurrentGains(DEFAULT_SENSOR_PROFILE.gainMultipliers);
    setColorTemp(DEFAULT_SENSOR_PROFILE.colorTempKelvin);
    setUniformity(DEFAULT_SENSOR_PROFILE.luxUniformityScore);
    setDeviceName(DEFAULT_SENSOR_PROFILE.deviceName);
    onSaveProfile(DEFAULT_SENSOR_PROFILE);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(CHAMBER_SPECIFICATIONS.openScadScript);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleDownloadScad = () => {
    const blob = new Blob([CHAMBER_SPECIFICATIONS.openScadScript], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cotton_chamber_optidark_v2.4.scad';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col my-8 animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center text-white">
              <Box className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                3D Printed Chamber &amp; Sensor Calibration
              </h3>
              <p className="text-xs text-slate-500">
                Zero-ambient darkness enclosure &amp; camera flash white balance standardization.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg text-sm"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="px-6 border-b border-slate-200 flex items-center gap-6 text-xs font-semibold bg-white">
          <button
            type="button"
            onClick={() => setActiveTab('calibrate')}
            className={`py-3.5 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'calibrate'
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>White Disc Calibration</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('chamber_blueprint')}
            className={`py-3.5 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'chamber_blueprint'
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Box className="w-4 h-4" />
            <span>3D Printed Chamber Blueprint</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('protocol')}
            className={`py-3.5 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'protocol'
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Lightbulb className="w-4 h-4" />
            <span>Optical Standardization Protocol</span>
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 space-y-6 overflow-y-auto max-h-[75vh]">
          {activeTab === 'calibrate' && (
            <div className="space-y-6 text-xs">
              {/* Device Profile info */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Target Hardware Profile
                  </span>
                  <div className="font-bold text-slate-900 text-sm">{deviceName}</div>
                  <div className="text-slate-500">
                    OptiDark Chamber v2.4 (35mm Fixed Focal Distance)
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {activeProfile.isActive && activeProfile.source === 'camera_measured' ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold text-[11px] flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Measured Calibration Active</span>
                    </span>
                  ) : activeProfile.source === 'simulated_preview' ? (
                    <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-semibold text-[11px] flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>Simulated Preview Only (Inactive)</span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-slate-200 text-slate-700 font-semibold text-[11px] flex items-center gap-1">
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Uncalibrated (1.0x Unity)</span>
                    </span>
                  )}
                </div>
              </div>

              {cameraError && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-2 text-xs">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{cameraError}</span>
                </div>
              )}

              {/* Calibration Viewport / Reticle */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-6">
                  <div className="relative aspect-square w-full rounded-2xl bg-black border border-slate-800 overflow-hidden shadow-inner flex items-center justify-center">
                    {cameraStream ? (
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-6 text-slate-400 space-y-2">
                        <div className="w-16 h-16 rounded-full border-4 border-dashed border-white/60 mx-auto flex items-center justify-center bg-white/20">
                          <div className="w-8 h-8 rounded-full bg-white shadow-md" />
                        </div>
                        <p className="text-[11px] font-medium text-slate-300">
                          Place 99% Diffuse White Disc into Chamber Collet
                        </p>
                      </div>
                    )}

                    {/* Circular White Target Reticle */}
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-40 h-40 border-2 border-dashed border-white rounded-full flex items-center justify-center">
                        <div className="w-16 h-16 border border-emerald-400 rounded-full" />
                      </div>
                      <span className="absolute bottom-3 px-3 py-1 bg-black/70 rounded-full text-[10px] text-white font-mono">
                        Reference Disc Target Zone (Ø 25mm)
                      </span>
                    </div>

                    {isCapturingWhite && (
                      <div className="absolute inset-0 bg-black/60 backdrop-blur-2xs flex flex-col items-center justify-center text-white gap-2">
                        <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
                        <span className="font-semibold text-xs">Sampling Flash White Point &amp; Sensor Gains...</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Calibration Readouts & Trigger */}
                <div className="md:col-span-6 space-y-4">
                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-sm">
                      Optical Sensor Calibration Matrix
                    </h4>
                    <p className="text-slate-600 leading-relaxed">
                      Smartphone LED flashes vary from 4500K to 6200K, and sensors introduce device-specific spectral biases. Capturing the white disc calculates precise Von Kries chromatic adaptation gains so every phone produces identical CIELAB coordinates.
                    </p>
                  </div>

                  {/* Calibration Metric Gauges */}
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                        White Point (RGB)
                      </span>
                      <span className="font-mono font-bold text-slate-900 text-sm block mt-0.5">
                        [{currentWhitePoint.join(', ')}]
                      </span>
                      <span className="text-[10px] text-slate-400">Target: [255, 255, 255]</span>
                    </div>

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                        Flash CCT (Kelvin)
                      </span>
                      <span className="font-mono font-bold text-emerald-700 text-sm block mt-0.5">
                        {colorTemp} K
                      </span>
                      <span className="text-[10px] text-slate-400">LED Spectrum</span>
                    </div>

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                        Chromatic Gains
                      </span>
                      <span className="font-mono font-bold text-slate-900 text-xs block mt-0.5">
                        {currentGains.map((g) => g.toFixed(3)).join(' : ')}
                      </span>
                      <span className="text-[10px] text-slate-400">[gR, gG, gB]</span>
                    </div>

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                        Chamber Uniformity
                      </span>
                      <span className="font-mono font-bold text-slate-900 text-sm block mt-0.5">
                        {uniformity > 0 ? `${uniformity}%` : 'Unmeasured'}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {uniformity > 0 ? 'Measured ROI Uniformity' : 'Requires live camera ROI'}
                      </span>
                    </div>
                  </div>

                  {/* Trigger & Reset Buttons */}
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handlePerformWhiteCalibration}
                      disabled={isCapturingWhite}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-xs transition-colors disabled:opacity-50"
                    >
                      <Sun className="w-4 h-4 text-amber-300" />
                      <span>
                        {hasLiveCamera
                          ? 'Measure Live Camera White Disc & Apply Gains'
                          : 'Preview Example White-Disc Gains (Simulated, Inactive)'}
                      </span>
                    </button>

                    {activeProfile.source !== 'uncalibrated' && (
                      <button
                        type="button"
                        onClick={handleResetToUnity}
                        className="w-full px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                      >
                        Reset to Uncalibrated Unity [1.000 : 1.000 : 1.000]
                      </button>
                    )}
                  </div>

                  {calibratedSuccessfully && (
                    <div className={`p-2.5 rounded-lg border flex items-center gap-2 font-semibold text-xs ${
                      activeProfile.isActive
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {activeProfile.isActive
                          ? 'Measured white-disc gains saved and actively applied to CV pixel pipeline.'
                          : 'Simulated preview computed (gains NOT applied to real CV pipeline without camera calibration).'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'chamber_blueprint' && (
            <div className="space-y-6 text-xs">
              {/* 3D Chamber Diagram & Architectural Features */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-7 space-y-4">
                  <div className="p-5 rounded-2xl bg-slate-950 text-white space-y-4 border border-slate-800 shadow-md">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                      <div className="font-bold text-sm text-emerald-400 flex items-center gap-2">
                        <Box className="w-4 h-4" />
                        <span>CottonChamber OptiDark v2.4 (CAD Schematic)</span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">100% Infill PETG</span>
                    </div>

                    {/* Chamber Cross-Section Diagram SVG */}
                    <div className="relative w-full aspect-16/9 bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center p-3 border border-slate-800">
                      <svg viewBox="0 0 320 180" className="w-full h-full">
                        {/* Outer light baffle enclosure */}
                        <path
                          d="M 50,20 L 270,20 L 270,160 L 50,160 Z"
                          fill="#1e293b"
                          stroke="#475569"
                          strokeWidth="2"
                        />
                        {/* Inner diffuse cavity */}
                        <path
                          d="M 70,36 L 250,36 L 250,144 L 70,144 Z"
                          fill="#0f172a"
                          stroke="#38bdf8"
                          strokeWidth="1.5"
                          strokeDasharray="3,3"
                        />
                        {/* Smartphone camera aperture */}
                        <rect x="85" y="10" width="30" height="26" fill="#10b981" rx="2" />
                        <text x="100" y="26" fontSize="7" fill="white" textAnchor="middle" fontFamily="sans-serif">
                          Lens
                        </text>

                        {/* Flash diffuser channel */}
                        <rect x="135" y="10" width="22" height="26" fill="#f59e0b" rx="2" />
                        <text x="146" y="26" fontSize="7" fill="white" textAnchor="middle" fontFamily="sans-serif">
                          Flash
                        </text>

                        {/* Integrating reflection baffle ring */}
                        <path
                          d="M 130,50 Q 160,85 190,50"
                          fill="none"
                          stroke="#fcd34d"
                          strokeWidth="2"
                        />
                        <text x="160" y="72" fontSize="6" fill="#fef08a" textAnchor="middle" fontFamily="sans-serif">
                          Diffuse PTFE Baffle
                        </text>

                        {/* Stem cut specimen in collet */}
                        <rect x="142" y="105" width="36" height="40" fill="#fef9c3" stroke="#84cc16" strokeWidth="1.5" rx="3" />
                        <circle cx="160" cy="125" r="14" fill="#fef08a" stroke="#d97706" strokeWidth="1" />
                        <circle cx="160" cy="125" r="4" fill="#ffffff" />
                        <text x="160" y="156" fontSize="7" fill="#64748b" textAnchor="middle" fontFamily="sans-serif">
                          Stem Specimen (Ø 14mm)
                        </text>

                        {/* Slide-in White Reference Disc Slot */}
                        <rect x="220" y="100" width="45" height="12" fill="#ffffff" stroke="#94a3b8" strokeWidth="1" rx="2" />
                        <text x="242" y="109" fontSize="6" fill="#0f172a" textAnchor="middle" fontFamily="sans-serif">
                          White Disc Slot
                        </text>

                        {/* Dimension callouts */}
                        <line x1="285" y1="20" x2="285" y2="160" stroke="#06b6d4" strokeWidth="1" />
                        <text x="305" y="94" fontSize="8" fill="#06b6d4" textAnchor="middle" fontFamily="monospace">
                          35mm
                        </text>
                      </svg>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-[11px] text-slate-300">
                      <div>
                        <strong className="text-white block">Focal Distance:</strong>
                        <span>35.0 mm (Fixed macro plane)</span>
                      </div>
                      <div>
                        <strong className="text-white block">Light Attenuation:</strong>
                        <span>&gt; 60 dB (0% sunlight penetration)</span>
                      </div>
                      <div>
                        <strong className="text-white block">Collet Clamp:</strong>
                        <span>Holds 8 mm – 22 mm cotton stems</span>
                      </div>
                      <div>
                        <strong className="text-white block">Internal Baffle:</strong>
                        <span>Converts point flash to ring light</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Print Specs & Code */}
                <div className="md:col-span-5 space-y-4">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                    <h5 className="font-bold text-slate-900">3D Printing Slicer Recommendations</h5>
                    <ul className="space-y-1.5 text-slate-600 text-[11px]">
                      <li>• <strong>Filament:</strong> Matte Carbon Black PETG (or matte black PLA).</li>
                      <li>• <strong>Infill:</strong> 100% Concentric infill to ensure absolute opacity.</li>
                      <li>• <strong>Layer Height:</strong> 0.16 mm for precision screw threads and bayonet clips.</li>
                      <li>• <strong>Diffuser Insert:</strong> Cut 0.8 mm natural PTFE sheet or print single-wall white PETG.</li>
                    </ul>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadScad}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold text-xs transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .SCAD File</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold text-xs transition-colors flex items-center gap-1"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-slate-500 text-[10px] uppercase font-bold mb-1">
                      Parametric OpenSCAD Source
                    </label>
                    <pre className="p-3 bg-slate-950 text-emerald-400 rounded-xl text-[10px] font-mono overflow-x-auto max-h-48 border border-slate-800">
                      {CHAMBER_SPECIFICATIONS.openScadScript}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'protocol' && (
            <div className="space-y-4 text-xs text-slate-600 leading-relaxed">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-emerald-950">
                <h4 className="font-bold text-sm text-emerald-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>The OptiDark Standardization Protocol</span>
                </h4>
                <p>
                  Measuring subtle vascular discoloration (such as pale olive-brown Verticillium flecks vs healthy ivory xylem) in open field conditions is notoriously vulnerable to ambient light shifts: cloudy skies, direct 12:00 PM sunlight, or tractor shadow.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                  <strong className="text-slate-900 block">Step 1: Chamber Fitment</strong>
                  <p className="text-[11px]">
                    Snap the 3D-printed chamber over your phone’s camera and LED flash. The internal diffuser aligns directly with the flash aperture.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                  <strong className="text-slate-900 block">Step 2: Reference Disc Calibration</strong>
                  <p className="text-[11px]">
                    Slide the supplied 99% diffuse white disc into the calibration slot. Run the 1-second flash capture to compute your sensor&apos;s chromatic adaptation matrix.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                  <strong className="text-slate-900 block">Step 3: High-Throughput Field Scouting</strong>
                  <p className="text-[11px]">
                    Insert freshly cut cotton stems into the collet. Every cut is imaged in 100% light-tight darkness with calibrated flash illumination.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="text-xs text-slate-500 font-mono">
            Active: {activeProfile.deviceName.split('(')[0]} · {activeProfile.colorTempKelvin}K
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
