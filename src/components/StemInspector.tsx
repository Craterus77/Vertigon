import React, { useState, useEffect, useRef } from 'react';
import {
  Upload,
  Camera,
  Sliders,
  Sparkles,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Info,
  Layers,
  Activity,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  Plus,
  Box,
  Cloud,
  CloudOff,
  HardDriveDownload,
  FolderOpen
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  CvCalibrationConfig,
  CvMasks,
  StemCvMetrics,
  AiPathologyReport,
  StemSampleRecord,
  StemColorAnalysis
} from '../types/stem';
import { PhoneSensorProfile } from '../types/chamber';
import { CottonCvProcessor, DEFAULT_CALIBRATION } from '../utils/stemCvEngine';
import { getPresetStemSamples, PresetStemSample } from '../data/presetSamples';
import {
  buildStemPhotoFilename,
  compressPhotoForCentralDb,
  savePhotoToLocalDrive,
  savePhotoToPhoneGallery,
  supportsLocalDirectoryPicker
} from '../utils/localPhotoDrive';
import { CalibrationDrawer } from './CalibrationDrawer';
import { CameraCaptureModal } from './CameraCaptureModal';
import { CielabSpectralAnalysis } from './CielabSpectralAnalysis';
import { ChamberCalibrationModal } from './ChamberCalibrationModal';

interface StemInspectorProps {
  onSaveToSurvey: (sample: StemSampleRecord) => Promise<{ cloudSynced: boolean }> | void;
  isAiReady: boolean;
  inspectedSample?: StemSampleRecord | null;
  sensorProfile: PhoneSensorProfile;
  onSaveSensorProfile: (profile: PhoneSensorProfile) => void;
  user: User | null;
  onSignIn: () => void;
  autoSaveLocal: boolean;
  onToggleAutoSaveLocal: (enabled: boolean) => void;
  localFolderName: string | null;
  onPickLocalFolder: () => void;
}

export const StemInspector: React.FC<StemInspectorProps> = ({
  onSaveToSurvey,
  isAiReady,
  inspectedSample,
  sensorProfile,
  onSaveSensorProfile,
  user,
  onSignIn,
  autoSaveLocal,
  onToggleAutoSaveLocal,
  localFolderName,
  onPickLocalFolder
}) => {
  // Samples & selection
  const presets = getPresetStemSamples();
  const [selectedPresetId, setSelectedPresetId] = useState<string>('real-stem-1-1');
  const [currentImageSrc, setCurrentImageSrc] = useState<string>('');

  // Scouting metadata
  const [fieldId, setFieldId] = useState<string>('Field 14-North');
  const [cultivar, setCultivar] = useState<string>('Sicot 748B3F');
  const [cutHeight, setCutHeight] = useState<string>('Cotyledonary node (2.5 cm)');
  const [growthStage, setGrowthStage] = useState<string>('Peak Boll Fill');
  const [gpsCoords, setGpsCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');

  // CV Analysis state
  const [cvConfig, setCvConfig] = useState<CvCalibrationConfig>(DEFAULT_CALIBRATION);
  const [cvMetrics, setCvMetrics] = useState<StemCvMetrics | null>(null);
  const [masks, setMasks] = useState<CvMasks | null>(null);
  const [colorAnalysis, setColorAnalysis] = useState<StemColorAnalysis | null>(null);
  const [isProcessingCv, setIsProcessingCv] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'annotated' | 'original' | 'heatmap' | 'xylem' | 'lesion'>('annotated');

  const [isChamberModalOpen, setIsChamberModalOpen] = useState(false);

  // AI Pathology analysis state
  const [aiReport, setAiReport] = useState<AiPathologyReport | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Modals & drawers
  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [storageFeedback, setStorageFeedback] = useState<string | null>(null);
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingAutoArchiveRef = useRef<{
    recordId: string;
    filename: string;
    imageSrc: string;
    localSaved: boolean;
  } | null>(null);

  const handleSaveSensorProfile = (newProfile: PhoneSensorProfile) => {
    onSaveSensorProfile(newProfile);
  };

  // White-balance gains apply only to the user's own images, never to bundled reference samples
  const isUserImage = !presets.some((p) => p.id === selectedPresetId);
  const appliedProfile = isUserImage ? sensorProfile : undefined;

  // Load initial real stem preset (unless an inspected sample is already queued)
  useEffect(() => {
    if (inspectedSample) return;
    const initialPreset = presets.find((p) => p.id === 'real-stem-1-1') || presets[0];
    if (initialPreset?.dataUrl) {
      setSelectedPresetId(initialPreset.id);
      setCurrentImageSrc(initialPreset.dataUrl);
      setFieldId(initialPreset.fieldId);
      setCultivar(initialPreset.cultivar);
      setCutHeight(initialPreset.cutLocation);
      setGrowthStage(initialPreset.growthStage);
    }
  }, []);

  // Sync when a user opens a stem sample from Batch Scout
  useEffect(() => {
    if (!inspectedSample) return;
    const matchedPreset = presets.find(
      (p) => inspectedSample.id.includes(p.id) || inspectedSample.sourceImageUrl === p.dataUrl
    );
    setSelectedPresetId(matchedPreset ? matchedPreset.id : 'batch-inspected');
    setCurrentImageSrc(inspectedSample.sourceImageUrl || inspectedSample.thumbnailUrl);
    setFieldId(inspectedSample.fieldId);
    setCultivar(inspectedSample.cultivar);
    setCutHeight(inspectedSample.cutHeight);
    setGrowthStage(inspectedSample.growthStage);
    setGpsCoords(inspectedSample.gpsCoordinates || null);
    setNotes(inspectedSample.notes || '');
    setAiReport(inspectedSample.aiReport || null);
    setAiError(null);
  }, [inspectedSample]);

  // Process CV whenever image, calibration config, or sensor profile changes
  useEffect(() => {
    if (!currentImageSrc) return;

    let isMounted = true;
    setIsProcessingCv(true);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try {
        const result = await CottonCvProcessor.analyzeImage(img, cvConfig, appliedProfile);
        if (isMounted) {
          setCvMetrics(result.metrics);
          setMasks(result.masks);
          setColorAnalysis(result.colorAnalysis);
          setIsProcessingCv(false);

          // Automatically archive newly captured/uploaded user photos to Central Cloud DB
          const pending = pendingAutoArchiveRef.current;
          if (pending && pending.imageSrc === currentImageSrc) {
            pendingAutoArchiveRef.current = null;
            const autoRecord: StemSampleRecord = {
              id: pending.recordId,
              filename: pending.filename,
              thumbnailUrl: result.masks.annotatedDataUrl || currentImageSrc,
              sourceImageUrl: currentImageSrc,
              sampleOrigin: 'field_survey',
              timestamp: new Date().toISOString(),
              fieldId,
              cultivar,
              cutHeight,
              growthStage,
              gpsCoordinates: gpsCoords || undefined,
              cvMetrics: result.metrics,
              colorAnalysis: result.colorAnalysis,
              masks: result.masks,
              notes: notes || undefined,
              localDeviceSaved: pending.localSaved
            };

            const res = await onSaveToSurvey(autoRecord);
            if (!isMounted) return;
            const localLabel = pending.localSaved ? 'Saved to local phone drive' : 'Kept in browser storage';
            if (res && res.cloudSynced) {
              setStorageFeedback(`${localLabel} & uploaded to Central Database.`);
            } else {
              setStorageFeedback(`${localLabel}. Sign in to upload to the Central Database.`);
            }
          }
        }
      } catch (err) {
        console.error('CV processing error:', err);
        if (isMounted) setIsProcessingCv(false);
      }
    };
    img.onerror = () => {
      if (isMounted) setIsProcessingCv(false);
    };
    img.src = currentImageSrc;

    return () => {
      isMounted = false;
    };
  }, [currentImageSrc, cvConfig, appliedProfile]);

  // Handle Preset Selection
  const handleSelectPreset = (preset: PresetStemSample) => {
    setSelectedPresetId(preset.id);
    setActiveRecordId(null);
    setStorageFeedback(null);
    if (preset.dataUrl) {
      setCurrentImageSrc(preset.dataUrl);
      setFieldId(preset.fieldId);
      setCultivar(preset.cultivar);
      setCutHeight(preset.cutLocation);
      setGrowthStage(preset.growthStage);
      setAiReport(null);
      setAiError(null);
    }
  };

  // Handle User File Upload -> auto-save to local phone drive & queue central DB upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedPresetId('custom-upload');
    setAiReport(null);
    setAiError(null);
    setStorageFeedback(null);

    const reader = new FileReader();
    reader.onload = async (event) => {
      if (typeof event.target?.result === 'string') {
        const dataUrl = event.target.result;
        const recordId = `sample-${Date.now()}`;
        const filename = file.name.endsWith('.jpg') || file.name.endsWith('.jpeg')
          ? file.name
          : buildStemPhotoFilename(fieldId, 'upload');

        let localSaved = false;
        if (autoSaveLocal) {
          const localRes = await savePhotoToLocalDrive(dataUrl, filename);
          localSaved = localRes.saved;
        }

        setActiveRecordId(recordId);
        pendingAutoArchiveRef.current = {
          recordId,
          filename,
          imageSrc: dataUrl,
          localSaved
        };
        setCurrentImageSrc(dataUrl);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Handle Camera Capture -> auto-save to local phone drive & queue central DB upload
  const handleCameraCapture = async (dataUrl: string) => {
    setSelectedPresetId('camera-capture');
    setAiReport(null);
    setAiError(null);
    setStorageFeedback(null);

    const recordId = `sample-${Date.now()}`;
    const filename = buildStemPhotoFilename(fieldId, 'cam');

    let localSaved = false;
    if (autoSaveLocal) {
      const localRes = await savePhotoToLocalDrive(dataUrl, filename);
      localSaved = localRes.saved;
    }

    setActiveRecordId(recordId);
    pendingAutoArchiveRef.current = {
      recordId,
      filename,
      imageSrc: dataUrl,
      localSaved
    };
    setCurrentImageSrc(dataUrl);
  };

  // Explicit Save Photo to Phone Gallery / Drive button
  const handleManualSavePhotoToPhone = async () => {
    if (!currentImageSrc) return;
    const filename = buildStemPhotoFilename(fieldId, 'cut');
    const result = await savePhotoToPhoneGallery(currentImageSrc, filename);
    if (result.saved) {
      setStorageFeedback(
        result.method === 'folder' && result.folderName
          ? `Photo saved to local folder "${result.folderName}" (${result.filename}).`
          : `Photo saved to your device (${result.filename}).`
      );
    }
  };

  // Fetch Geolocation
  const handleFetchGps = () => {
    setGpsError(null);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsCoords({
            latitude: parseFloat(pos.coords.latitude.toFixed(6)),
            longitude: parseFloat(pos.coords.longitude.toFixed(6))
          });
        },
        (err) => {
          console.warn('Geolocation error:', err);
          setGpsError('GPS unavailable — allow browser location permission or record without coordinates.');
        }
      );
    } else {
      setGpsError('Geolocation is not supported by this browser.');
    }
  };

  // Call Server-side Gemini Multimodal Pathologist
  const handleRunAiDiagnosis = async () => {
    if (!currentImageSrc) return;
    if (!user) {
      setAiError('Sign in to run AI analysis.');
      return;
    }

    setIsLoadingAi(true);
    setAiError(null);

    try {
      let imageDataUrl = currentImageSrc;
      if (!imageDataUrl.startsWith('data:')) {
        const imgResponse = await fetch(imageDataUrl);
        if (!imgResponse.ok) {
          throw new Error(`Unable to read stem image asset (${imgResponse.status})`);
        }
        const blob = await imgResponse.blob();
        imageDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('Failed to encode stem image for AI analysis'));
          reader.readAsDataURL(blob);
        });
      }

      // Downscale before upload: keeps requests small and well under the server's size limit.
      try {
        const compact = await compressPhotoForCentralDb(imageDataUrl, 1600, 4_000_000);
        imageDataUrl = compact.dataUrl;
      } catch (compressErr) {
        console.warn('Image downscale before AI analysis failed; sending original:', compressErr);
      }

      const mimeMatch = imageDataUrl.match(/^data:(image\/\w+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

      const payload = {
        imageBase64: imageDataUrl,
        mimeType,
        metadata: {
          fieldId,
          cultivar,
          cutHeight,
          growthStage
        },
        cvMetrics: cvMetrics
          ? {
              browningPercentage: cvMetrics.browningPercentage,
              severityGrade: cvMetrics.severityGrade,
              pithInvasionRatio: cvMetrics.pithInvasionRatio
            }
          : undefined
      };

      if (!user) {
        throw new Error('Sign in to run AI analysis.');
      }
      const idToken = await user.getIdToken();

      const res = await fetch('/api/analyze-stem', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errorJson = await res.json().catch(() => ({}));
        throw new Error(errorJson.error || `Server responded with ${res.status}`);
      }

      const diagnosisData: AiPathologyReport = await res.json();
      setAiReport(diagnosisData);
    } catch (err: any) {
      console.error('AI diagnosis error:', err);
      setAiError(err.message || 'Failed to complete pathological diagnosis.');
    } finally {
      setIsLoadingAi(false);
    }
  };

  // Save current inspection to field survey records & Central Cloud DB
  const handleSaveSample = async () => {
    if (!cvMetrics || !cvMetrics.stemDetected) return;

    const matchedPreset = presets.find((p) => p.id === selectedPresetId);
    const sampleOrigin = matchedPreset
      ? matchedPreset.isRealSample
        ? 'real_reference'
        : 'synthetic_demo'
      : inspectedSample?.sampleOrigin || 'field_survey';

    const recordId = activeRecordId || `sample-${Date.now()}`;
    const filename = buildStemPhotoFilename(fieldId);

    const record: StemSampleRecord = {
      id: recordId,
      filename,
      thumbnailUrl: masks?.annotatedDataUrl || currentImageSrc,
      sourceImageUrl: currentImageSrc,
      sampleOrigin,
      timestamp: new Date().toISOString(),
      fieldId,
      cultivar,
      cutHeight,
      growthStage,
      gpsCoordinates: gpsCoords || undefined,
      cvMetrics,
      colorAnalysis: colorAnalysis || undefined,
      masks: masks || undefined,
      aiReport: aiReport || undefined,
      notes: notes || undefined,
      localDeviceSaved: autoSaveLocal
    };

    const res = await onSaveToSurvey(record);
    setActiveRecordId(recordId);
    setSaveSuccessMsg(
      res && res.cloudSynced
        ? 'Sample saved to Central Cloud Database and local device storage.'
        : 'Sample saved locally on device. Sign in to sync to the Central Cloud Database.'
    );
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  const gradeInfo =
    cvMetrics && !cvMetrics.stemDetected
      ? {
          label: 'No Stem Detected',
          tone: 'text-rose-700 bg-rose-50 border-rose-200',
          description: 'No circular vascular cylinder with adequate contrast was found. Ensure the cut stem is centered inside the provided OptiDark chamber with flash enabled.'
        }
      : cvMetrics
      ? CottonCvProcessor.getGradeLabel(cvMetrics.severityGrade)
      : CottonCvProcessor.getGradeLabel(0);

  // Active image display source based on view mode
  const getActiveDisplayImage = () => {
    if (!masks) return currentImageSrc;
    switch (viewMode) {
      case 'annotated':
        return masks.annotatedDataUrl;
      case 'heatmap':
        return masks.heatmapDataUrl;
      case 'xylem':
        return masks.xylemMaskDataUrl;
      case 'lesion':
        return masks.lesionMaskDataUrl;
      default:
        return currentImageSrc;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* 1. Preset Stem Samples Bar */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Reference Stem Cut Samples</h2>
            <p className="text-xs text-slate-500">
              Select standard pathological cuts to test vascular browning detection or load field samples.
            </p>
          </div>
          {/* Capture actions first; on phones they span the width as large tap targets */}
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsCameraOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-lg border border-brand-600 bg-brand-600 text-sm sm:text-xs font-semibold text-white hover:bg-brand-700 shadow-xs transition-colors"
            >
              <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span>Camera</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-700 hover:bg-brand-50 hover:border-brand-200 shadow-xs transition-colors"
            >
              <Upload className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-600" />
              <span>Upload Cut</span>
            </button>
            <button
              type="button"
              onClick={() => setIsChamberModalOpen(true)}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-brand-200 bg-brand-50 text-xs font-semibold text-brand-700 hover:bg-brand-100 shadow-2xs transition-colors whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5 text-brand-600" />
              <span>Chamber &amp; Disc Calibrate</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileUpload}
            />
          </div>
        </div>

        {/* Preset sample cards: swipeable strip on phones, grid from sm up */}
        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:overflow-visible sm:grid sm:grid-cols-3 lg:grid-cols-5">
          {presets.map((preset) => {
            const isSelected = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`w-28 shrink-0 snap-start sm:w-auto text-left p-2.5 rounded-xl border transition-all ${
                  isSelected
                    ? 'border-brand-600 bg-brand-50/70 shadow-xs ring-1 ring-brand-600'
                    : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/30'
                }`}
              >
                <div className="aspect-square w-full rounded-lg bg-slate-100 overflow-hidden mb-2 border border-slate-200">
                  {preset.dataUrl && (
                    <img
                      src={preset.dataUrl}
                      alt={preset.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="text-[11px] font-bold text-slate-900 truncate">{preset.name.split(':')[0]}</div>
                <div className="text-[10px] text-slate-500 truncate">{preset.expectedDiagnosis.split('(')[0]}</div>
                <div className="text-[10px] font-mono text-brand-600 font-semibold mt-1">
                  Grade {preset.targetGrade} · {preset.expectedVbi}% VBI
                </div>
              </button>
            );
          })}
        </div>
        {/* Dual Storage Status Strip: Central Cloud DB + Local Phone Drive */}
        <div className="mt-4 p-3 rounded-xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {user ? (
              <span className="inline-flex items-center gap-1.5 text-brand-800 font-semibold">
                <Cloud className="w-4 h-4 text-brand-600" />
                <span>Central Database Connected · Photos auto-upload</span>
              </span>
            ) : (
              <div className="inline-flex items-center gap-2 text-slate-600">
                <CloudOff className="w-4 h-4 text-amber-500" />
                <span>Sign in to auto-upload photos to the Central Database</span>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-2.5 py-1 rounded-md bg-brand-600 hover:bg-brand-700 text-white font-bold text-[11px] transition-colors"
                >
                  Sign In
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={autoSaveLocal}
                onChange={(e) => onToggleAutoSaveLocal(e.target.checked)}
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
              />
              <span>Auto-save to phone drive{localFolderName ? ` (${localFolderName})` : ''}</span>
            </label>
            {supportsLocalDirectoryPicker() && (
              <button
                type="button"
                onClick={onPickLocalFolder}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-brand-50 hover:border-brand-200 text-[11px] font-semibold text-slate-700 transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-brand-600" />
                <span>{localFolderName ? 'Change Folder' : 'Pick Folder'}</span>
              </button>
            )}
          </div>
        </div>

        {storageFeedback && (
          <div className="mt-2.5 px-3.5 py-2 rounded-lg bg-brand-50 border border-brand-200 text-xs font-medium text-brand-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-brand-600 shrink-0" />
            <span>{storageFeedback}</span>
          </div>
        )}
      </div>

      {/* 2. Main Inspection Workspace: 2-Column Split Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Viewport & View Mode Tabs (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            {/* Viewport Control Bar */}
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
              {/* View Mode Segmented Tabs */}
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg max-w-full overflow-x-auto [&>button]:whitespace-nowrap [&>button]:shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('annotated')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    viewMode === 'annotated'
                      ? 'bg-white text-brand-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  CV Detection
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('original')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    viewMode === 'original'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Raw Cut
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('heatmap')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    viewMode === 'heatmap'
                      ? 'bg-white text-rose-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Heatmap
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('xylem')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    viewMode === 'xylem'
                      ? 'bg-white text-cyan-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Xylem ROI
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('lesion')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    viewMode === 'lesion'
                      ? 'bg-white text-red-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Lesion Mask
                </button>
              </div>

              {/* Viewport Right Actions */}
              <div className="flex items-center gap-2">
                {currentImageSrc && (
                  <button
                    type="button"
                    onClick={handleManualSavePhotoToPhone}
                    title="Save photo to phone gallery or local drive"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg shadow-2xs transition-colors"
                  >
                    <HardDriveDownload className="w-3.5 h-3.5 text-brand-600" />
                    <span>Save to Phone</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsCalibrationOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg shadow-2xs transition-colors"
                >
                  <Sliders className="w-3.5 h-3.5 text-slate-500" />
                  <span>Calibrate CV</span>
                </button>
              </div>
            </div>

            {/* Canvas Viewport Frame */}
            <div className="relative aspect-square w-full bg-slate-950 flex items-center justify-center overflow-hidden">
              {currentImageSrc ? (
                <img
                  src={getActiveDisplayImage()}
                  alt="Cotton Stem Cut Cross Section"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-center text-slate-400 p-8">
                  <Layers className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No stem cut loaded</p>
                </div>
              )}

              {/* In-canvas legend HUD */}
              {viewMode === 'annotated' && (
                <div className="absolute bottom-3 left-3 bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-lg px-3 py-2 text-[11px] text-white flex items-center gap-4">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block" />
                    <span className="text-slate-300">Cyan: Xylem Cylinder</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                    <span className="text-slate-300">Red: Necrotic Lesions</span>
                  </div>
                </div>
              )}

              {/* Processing Spinner */}
              {isProcessingCv && (
                <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-2xs flex items-center justify-center text-white text-xs font-medium gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-brand-300" />
                  <span>Segmenting vascular cylinder...</span>
                </div>
              )}
            </div>

            {/* Quantitative Diagnostics Ribbon below image */}
            <div className="p-4 bg-slate-50/80 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  VBI Percentage
                </span>
                <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                  {cvMetrics?.stemDetected ? `${cvMetrics.browningPercentage.toFixed(1)}%` : '--'}
                </span>
                <span className="text-[10px] text-slate-500 block">of vascular ring</span>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Severity Grade
                </span>
                <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                  {cvMetrics?.stemDetected ? `Grade ${cvMetrics.severityGrade}` : '--'}
                </span>
                <span className="text-[10px] text-slate-500 block">0–5 visual scale</span>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Pith Core Invasion
                </span>
                <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                  {cvMetrics?.stemDetected ? `${(cvMetrics.pithInvasionRatio * 100).toFixed(0)}%` : '--'}
                </span>
                <span className="text-[10px] text-slate-500 block">Fusarium indicator</span>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Ring Concentricity
                </span>
                <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                  {cvMetrics?.stemDetected ? `${(cvMetrics.concentricityScore * 100).toFixed(0)}%` : '--'}
                </span>
                <span className="text-[10px] text-slate-500 block">Verticillium indicator</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Pathological Diagnosis, Scout Metadata & Actions (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Severity & Presumptive Verdict Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            {/* Grade badge sits above the heading so long diagnoses never collide with it */}
            <div className="flex flex-col-reverse items-start gap-2">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Computer Vision Diagnostic Verdict
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  {cvMetrics?.presumptiveDiagnosis || 'Analyzing Stem Cut...'}
                </h3>
              </div>
              <div className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${gradeInfo.tone}`}>
                {gradeInfo.label}
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {gradeInfo.description}
            </p>

            <div className="grid grid-cols-2 gap-3 pt-2 text-xs border-t border-slate-100">
              <div>
                <span className="text-slate-500 block">
                  {cvMetrics?.stemDetected
                    ? cvMetrics.scaleIsAssumed
                      ? `Est. Occluded Area (Assumed Ø${cvMetrics.estimatedDiameterMm.toFixed(0)} mm):`
                      : `Calibrated Area (Ø${cvMetrics.estimatedDiameterMm.toFixed(1)} mm):`
                    : 'Occluded Vessel Area:'}
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {cvMetrics?.stemDetected ? `${cvMetrics.occludedAreaMm2} mm²` : '--'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">
                  CV Heuristic Score {cvMetrics?.calibrationApplied ? '· WB Active' : ''}:
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {cvMetrics?.stemDetected ? `${Math.round(cvMetrics.confidence * 100)}% (heuristic)` : '--'}
                </span>
              </div>
            </div>

            {/* Deep Pathological AI Action */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleRunAiDiagnosis}
                disabled={isLoadingAi || !currentImageSrc}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-brand-950 hover:bg-brand-900 text-white text-xs font-bold rounded-xl shadow-xs transition-colors disabled:opacity-50"
              >
                {isLoadingAi ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-brand-300" />
                    <span>Consulting Gemini Pathologist...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-brand-300" />
                    <span>Run Deep Pathological AI Diagnosis</span>
                  </>
                )}
              </button>
            </div>

            {aiError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}
          </div>

          {/* Deep Pathological AI Diagnosis Details (when loaded) */}
          {aiReport && (
            <div className="bg-white rounded-2xl border border-brand-200 p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-brand-100 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-brand-600" />
                  <h4 className="text-sm font-bold text-slate-900">Pathological AI Diagnosis</h4>
                </div>
                <span className="text-xs font-mono font-semibold text-brand-700">
                  {Math.round(aiReport.confidenceScore * 100)}% Confidence
                </span>
              </div>

              <div>
                <span className="text-xs text-slate-500 block">Primary Pathogen / Etiology:</span>
                <div className="text-base font-bold text-slate-900">{aiReport.primaryDiagnosis}</div>
                <div className="text-xs font-mono italic text-brand-700">{aiReport.pathogenScientificName}</div>
              </div>

              <div className="p-3 bg-brand-50/70 rounded-xl border border-brand-100 text-xs text-slate-700 leading-relaxed">
                <strong className="text-slate-900 font-semibold block mb-1">Differential Reasoning:</strong>
                {aiReport.differentialDiagnosisSummary}
              </div>

              {/* Anatomical Observations */}
              <div className="space-y-1.5 text-xs">
                <strong className="text-slate-900 block font-semibold">Tissue Anatomy Breakdown:</strong>
                <div className="flex justify-between border-b border-slate-100 pb-1">
                  <span className="text-slate-500">Xylem Ring:</span>
                  <span className="text-slate-800 font-medium">{aiReport.anatomicalObservations.xylemRingStatus}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-1">
                  <span className="text-slate-500">Pith Core:</span>
                  <span className="text-slate-800 font-medium">{aiReport.anatomicalObservations.pithCoreStatus}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-1">
                  <span className="text-slate-500">Color / Pattern:</span>
                  <span className="text-slate-800 font-medium">
                    {aiReport.anatomicalObservations.discolorationColorTone} (
                    {aiReport.anatomicalObservations.patternDistribution})
                  </span>
                </div>
              </div>

              {/* Agronomic Recommendations */}
              <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                <strong className="text-slate-900 block font-semibold">Agronomic Recommendations:</strong>
                <div className="p-2.5 bg-slate-50 rounded-lg space-y-1.5">
                  <p>
                    <strong className="text-slate-900">Scout Action:</strong>{' '}
                    <span className="text-slate-700">{aiReport.agronomicRecommendations.immediateAction}</span>
                  </p>
                  <p>
                    <strong className="text-slate-900">Cultivar Choice:</strong>{' '}
                    <span className="text-slate-700">{aiReport.agronomicRecommendations.cultivarStrategy}</span>
                  </p>
                  <p>
                    <strong className="text-slate-900">Rotation:</strong>{' '}
                    <span className="text-slate-700">{aiReport.agronomicRecommendations.rotationAdvice}</span>
                  </p>
                  <p>
                    <strong className="text-slate-900">Sanitation:</strong>{' '}
                    <span className="text-slate-700">{aiReport.agronomicRecommendations.sanitationHarvestNote}</span>
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Field Scout Metadata & Save to Survey */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-brand-600" />
              <span>Field Sampling Parameters</span>
            </h4>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Field Block ID</label>
                <input
                  type="text"
                  value={fieldId}
                  onChange={(e) => setFieldId(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-brand-600 text-slate-900 font-medium"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Cotton Cultivar</label>
                <input
                  type="text"
                  value={cultivar}
                  onChange={(e) => setCultivar(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-brand-600 text-slate-900 font-medium"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Cut Elevation</label>
                <select
                  value={cutHeight}
                  onChange={(e) => setCutHeight(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-brand-600 text-slate-900 font-medium bg-white"
                >
                  <option value="Cotyledonary node (2.5 cm)">Cotyledonary node (2.5 cm)</option>
                  <option value="5 cm above soil">5 cm above soil</option>
                  <option value="15 cm (mid-stem)">15 cm (mid-stem)</option>
                  <option value="Taproot / Crown node">Taproot / Crown node</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Growth Stage</label>
                <select
                  value={growthStage}
                  onChange={(e) => setGrowthStage(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-brand-600 text-slate-900 font-medium bg-white"
                >
                  <option value="Early Squaring">Early Squaring</option>
                  <option value="Peak Flowering">Peak Flowering</option>
                  <option value="Peak Boll Fill">Peak Boll Fill</option>
                  <option value="Cutout">Cutout</option>
                  <option value="Defoliation">Defoliation Timing</option>
                </select>
              </div>
            </div>

            {/* GPS Location Button */}
            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={handleFetchGps}
                  className="inline-flex items-center gap-1.5 text-brand-600 hover:text-brand-800 font-semibold"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{gpsCoords ? `GPS: ${gpsCoords.latitude}, ${gpsCoords.longitude}` : 'Tag GPS Location'}</span>
                </button>
              </div>
              {gpsError && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1">
                  {gpsError}
                </p>
              )}
            </div>

            {/* Scout Notes */}
            <div>
              <label className="block text-slate-600 text-xs font-medium mb-1">Scout Field Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observed foliar chlorosis, irrigation status, weed pressure..."
                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-brand-600 text-xs text-slate-900"
              />
            </div>

            {/* Save to survey record button */}
            <button
              type="button"
              onClick={handleSaveSample}
              disabled={!cvMetrics || !cvMetrics.stemDetected}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Cut to Field Survey Log</span>
            </button>

            {saveSuccessMsg && (
              <div className="flex items-center gap-2 p-2.5 bg-brand-50 border border-brand-200 rounded-lg text-xs font-semibold text-brand-800">
                <CheckCircle2 className="w-4 h-4 text-brand-600 shrink-0" />
                <span>{saveSuccessMsg}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. CIELAB Spectral & Vascular Color Cluster Analysis */}
      {colorAnalysis && cvMetrics?.stemDetected && (
        <CielabSpectralAnalysis colorAnalysis={colorAnalysis} />
      )}

      {/* Calibration Drawer */}
      <CalibrationDrawer
        isOpen={isCalibrationOpen}
        onClose={() => setIsCalibrationOpen(false)}
        config={cvConfig}
        onChangeConfig={setCvConfig}
      />

      {/* Camera Capture Modal */}
      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={handleCameraCapture}
      />

      {/* OptiDark Chamber & Sensor White Balance Calibration Modal */}
      <ChamberCalibrationModal
        isOpen={isChamberModalOpen}
        onClose={() => setIsChamberModalOpen(false)}
        activeProfile={sensorProfile}
        onSaveProfile={handleSaveSensorProfile}
      />
    </div>
  );
};
