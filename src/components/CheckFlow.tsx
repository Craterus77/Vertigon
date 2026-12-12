import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  HardDriveDownload,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  AiPathologyReport,
  CvCalibrationConfig,
  CvMasks,
  StemColorAnalysis,
  StemCvMetrics,
  StemSampleRecord
} from '../types/stem';
import { PhoneSensorProfile } from '../types/chamber';
import { CottonCvProcessor, DEFAULT_CALIBRATION } from '../utils/stemCvEngine';
import { getPresetStemSamples } from '../data/presetSamples';
import {
  buildStemPhotoFilename,
  compressPhotoForCentralDb,
  savePhotoToLocalDrive,
  savePhotoToPhoneGallery
} from '../utils/localPhotoDrive';
import { CalibrationDrawer } from './CalibrationDrawer';
import { CameraCaptureModal } from './CameraCaptureModal';
import { CielabSpectralAnalysis } from './CielabSpectralAnalysis';

export type CheckFlowMode =
  | { kind: 'new'; openCamera?: boolean; initialImage?: string; initialFilename?: string }
  | { kind: 'existing'; sample: StemSampleRecord }
  | { kind: 'reference'; presetId: string };

type Step = 'photo' | 'details' | 'result';

interface CheckFlowProps {
  mode: CheckFlowMode;
  sensorProfile: PhoneSensorProfile;
  isCalibrated: boolean;
  onOpenChamber: () => void;
  isAiReady: boolean;
  user: User | null;
  onSignIn: () => void;
  autoSaveLocal: boolean;
  onSaveToSurvey: (sample: StemSampleRecord) => Promise<{ cloudSynced: boolean }> | void;
  /** Leave the flow. `message` is shown on the next screen. */
  onFinish: (message?: string) => void;
  onBack: () => void;
}

export const CUT_HEIGHT_OPTIONS = [
  { value: 'Cotyledonary node (2.5 cm)', label: 'Cotyledon node' },
  { value: '5 cm above soil', label: '5 cm' },
  { value: '15 cm (mid-stem)', label: '15 cm' },
  { value: 'Taproot / Crown node', label: 'Crown' }
];

const GROWTH_STAGES = ['Early Squaring', 'Peak Flowering', 'Peak Boll Fill', 'Cutout', 'Defoliation'];

const LAST_DETAILS_KEY = 'vertigon_last_details';

interface RememberedDetails {
  fieldId: string;
  cutHeight: string;
  growthStage: string;
  cultivar: string;
}

function loadRememberedDetails(): RememberedDetails {
  try {
    const raw = localStorage.getItem(LAST_DETAILS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        fieldId: typeof parsed.fieldId === 'string' ? parsed.fieldId : '',
        cutHeight: typeof parsed.cutHeight === 'string' ? parsed.cutHeight : '',
        growthStage: typeof parsed.growthStage === 'string' ? parsed.growthStage : '',
        cultivar: typeof parsed.cultivar === 'string' ? parsed.cultivar : ''
      };
    }
  } catch {
    // ignore corrupt storage
  }
  return { fieldId: '', cutHeight: '', growthStage: '', cultivar: '' };
}

const StepBar: React.FC<{ step: Step }> = ({ step }) => {
  const index = step === 'photo' ? 0 : step === 'details' ? 1 : 2;
  const names = ['Photo', 'Details', 'Result'];
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm font-semibold text-slate-600">
        <span>
          Step {index + 1} of 3: {names[index]}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
        {names.map((name, i) => (
          <div key={name} className={`h-1.5 rounded-full ${i <= index ? 'bg-brand-600' : 'bg-brand-200'}`} />
        ))}
      </div>
    </div>
  );
};

export const CheckFlow: React.FC<CheckFlowProps> = ({
  mode,
  sensorProfile,
  isCalibrated,
  onOpenChamber,
  isAiReady,
  user,
  onSignIn,
  autoSaveLocal,
  onSaveToSurvey,
  onFinish,
  onBack
}) => {
  const presets = getPresetStemSamples();
  const referencePreset = mode.kind === 'reference' ? presets.find((p) => p.id === mode.presetId) : undefined;
  const existing = mode.kind === 'existing' ? mode.sample : undefined;
  const remembered = useRef(loadRememberedDetails()).current;

  const [step, setStep] = useState<Step>(mode.kind === 'new' ? 'photo' : 'result');
  const [imageSrc, setImageSrc] = useState<string>(
    existing
      ? existing.sourceImageUrl || existing.thumbnailUrl
      : referencePreset?.dataUrl || (mode.kind === 'new' ? mode.initialImage || '' : '')
  );

  // Details
  const [fieldId, setFieldId] = useState(existing?.fieldId ?? referencePreset?.fieldId ?? remembered.fieldId);
  const [cutHeight, setCutHeight] = useState(existing?.cutHeight ?? referencePreset?.cutLocation ?? remembered.cutHeight);
  const [growthStage, setGrowthStage] = useState(existing?.growthStage ?? referencePreset?.growthStage ?? remembered.growthStage);
  const [cultivar, setCultivar] = useState(existing?.cultivar ?? referencePreset?.cultivar ?? remembered.cultivar);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [gpsCoords, setGpsCoords] = useState<{ latitude: number; longitude: number } | null>(
    existing?.gpsCoordinates ?? null
  );
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'finding' | 'found' | 'unavailable'>(
    existing?.gpsCoordinates ? 'found' : 'idle'
  );
  const [showErrors, setShowErrors] = useState(false);

  // Computer vision
  const [cvConfig, setCvConfig] = useState<CvCalibrationConfig>(DEFAULT_CALIBRATION);
  const [cvMetrics, setCvMetrics] = useState<StemCvMetrics | null>(null);
  const [masks, setMasks] = useState<CvMasks | null>(null);
  const [colorAnalysis, setColorAnalysis] = useState<StemColorAnalysis | null>(null);
  const [isProcessingCv, setIsProcessingCv] = useState(false);
  const [viewMode, setViewMode] = useState<'annotated' | 'original' | 'heatmap' | 'xylem' | 'lesion'>('annotated');

  // AI second opinion
  const [aiReport, setAiReport] = useState<AiPathologyReport | null>(existing?.aiReport ?? null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // UI
  const [isCameraOpen, setIsCameraOpen] = useState(mode.kind === 'new' && Boolean(mode.openCamera));
  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const recordIdRef = useRef<string>(existing?.id ?? `sample-${Date.now()}`);
  const filenameRef = useRef<string>(
    existing?.filename ?? (mode.kind === 'new' && mode.initialFilename ? mode.initialFilename : '')
  );
  const localSavedRef = useRef<boolean>(Boolean(existing?.localDeviceSaved));

  // White balance gains apply only to the user's own photos, never to bundled reference samples
  const appliedProfile = mode.kind === 'reference' ? undefined : sensorProfile;

  // Run computer vision whenever the photo, CV calibration or sensor profile changes
  useEffect(() => {
    if (!imageSrc) {
      setCvMetrics(null);
      setMasks(null);
      setColorAnalysis(null);
      return;
    }
    let isMounted = true;
    setIsProcessingCv(true);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try {
        const result = await CottonCvProcessor.analyzeImage(img, cvConfig, appliedProfile);
        if (!isMounted) return;
        setCvMetrics(result.metrics);
        setMasks(result.masks);
        setColorAnalysis(result.colorAnalysis);
      } catch (err) {
        console.error('CV processing error:', err);
      } finally {
        if (isMounted) setIsProcessingCv(false);
      }
    };
    img.onerror = () => {
      if (isMounted) setIsProcessingCv(false);
    };
    img.src = imageSrc;
    return () => {
      isMounted = false;
    };
  }, [imageSrc, cvConfig, appliedProfile]);

  // Uploaded photo passed in from Home: keep a local phone copy if auto-save is on
  useEffect(() => {
    if (mode.kind === 'new' && mode.initialImage && autoSaveLocal) {
      const name = filenameRef.current || buildStemPhotoFilename(fieldId || 'block', 'upload');
      filenameRef.current = name;
      void savePhotoToLocalDrive(mode.initialImage, name).then((res) => {
        localSavedRef.current = res.saved;
      });
    }
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Start each step at the top of the page
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  // Try to tag GPS once the person reaches the details step
  useEffect(() => {
    if (step !== 'details' || gpsCoords || gpsStatus !== 'idle') return;
    if (!('geolocation' in navigator)) {
      setGpsStatus('unavailable');
      return;
    }
    setGpsStatus('finding');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          latitude: parseFloat(pos.coords.latitude.toFixed(6)),
          longitude: parseFloat(pos.coords.longitude.toFixed(6))
        });
        setGpsStatus('found');
      },
      () => setGpsStatus('unavailable'),
      { timeout: 10000, maximumAge: 60000 }
    );
  }, [step, gpsCoords, gpsStatus]);

  const acceptNewPhoto = async (dataUrl: string, kind: 'cam' | 'upload', originalName?: string) => {
    recordIdRef.current = `sample-${Date.now()}`;
    const name =
      originalName && /\.jpe?g$/i.test(originalName) ? originalName : buildStemPhotoFilename(fieldId || 'block', kind);
    filenameRef.current = name;
    localSavedRef.current = false;
    setAiReport(null);
    setAiError(null);
    setFeedback(null);
    setImageSrc(dataUrl);
    setStep('photo');
    if (autoSaveLocal) {
      const res = await savePhotoToLocalDrive(dataUrl, name);
      localSavedRef.current = res.saved;
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === 'string') {
        void acceptNewPhoto(event.target.result, 'upload', file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const missingBlock = !fieldId.trim();
  const missingCut = !cutHeight;

  const handleSeeResult = () => {
    if (missingBlock || missingCut) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);
    setStep('result');
  };

  const buildRecord = (): StemSampleRecord | null => {
    if (!cvMetrics || !cvMetrics.stemDetected) return null;
    return {
      id: recordIdRef.current,
      filename: filenameRef.current || buildStemPhotoFilename(fieldId),
      thumbnailUrl: masks?.annotatedDataUrl || imageSrc,
      sourceImageUrl: imageSrc,
      sampleOrigin: existing?.sampleOrigin || 'field_survey',
      timestamp: existing?.timestamp || new Date().toISOString(),
      fieldId: fieldId.trim(),
      cultivar: cultivar.trim(),
      cutHeight,
      growthStage,
      gpsCoordinates: gpsCoords || undefined,
      cvMetrics,
      colorAnalysis: colorAnalysis || undefined,
      masks: masks || undefined,
      aiReport: aiReport || undefined,
      notes: notes.trim() || undefined,
      localDeviceSaved: localSavedRef.current
    };
  };

  const saveCurrent = async (): Promise<string | null> => {
    const record = buildRecord();
    if (!record) return null;
    setIsSaving(true);
    try {
      localStorage.setItem(
        LAST_DETAILS_KEY,
        JSON.stringify({ fieldId: record.fieldId, cutHeight, growthStage, cultivar: record.cultivar })
      );
      const res = await onSaveToSurvey(record);
      return res && res.cloudSynced
        ? 'Saved to this device and the shared database.'
        : user
        ? 'Saved to this device. Upload to the shared database failed; it will retry from Account and sync.'
        : 'Saved to this device. Sign in to share it to the database.';
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveNext = async () => {
    const msg = await saveCurrent();
    if (!msg) return;
    // Keep block, cut height, stage and cultivar for the next cut
    setImageSrc('');
    setNotes('');
    setAiReport(null);
    setAiError(null);
    setGpsCoords(null);
    setGpsStatus('idle');
    setViewMode('annotated');
    recordIdRef.current = `sample-${Date.now()}`;
    filenameRef.current = '';
    localSavedRef.current = false;
    setFeedback(msg);
    setStep('photo');
    setIsCameraOpen(true);
  };

  const handleSaveFinish = async () => {
    const msg = await saveCurrent();
    if (msg) onFinish(msg);
  };

  const handleRunAi = async () => {
    if (!imageSrc) return;
    if (!user) {
      onSignIn();
      return;
    }
    setIsLoadingAi(true);
    setAiError(null);
    try {
      let imageDataUrl = imageSrc;
      if (!imageDataUrl.startsWith('data:')) {
        const imgResponse = await fetch(imageDataUrl);
        if (!imgResponse.ok) throw new Error(`Unable to read stem image (${imgResponse.status})`);
        const blob = await imgResponse.blob();
        imageDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('Failed to encode stem image for AI analysis'));
          reader.readAsDataURL(blob);
        });
      }
      try {
        const compact = await compressPhotoForCentralDb(imageDataUrl, 1600, 4_000_000);
        imageDataUrl = compact.dataUrl;
      } catch (compressErr) {
        console.warn('Image downscale before AI analysis failed; sending original:', compressErr);
      }
      const mimeMatch = imageDataUrl.match(/^data:(image\/\w+);base64,/);
      const idToken = await user.getIdToken();
      const res = await fetch('/api/analyze-stem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          imageBase64: imageDataUrl,
          mimeType: mimeMatch ? mimeMatch[1] : 'image/jpeg',
          metadata: { fieldId, cultivar, cutHeight, growthStage },
          cvMetrics: cvMetrics
            ? {
                browningPercentage: cvMetrics.browningPercentage,
                severityGrade: cvMetrics.severityGrade,
                pithInvasionRatio: cvMetrics.pithInvasionRatio
              }
            : undefined
        })
      });
      if (!res.ok) {
        const errorJson = await res.json().catch(() => ({}));
        throw new Error(errorJson.error || `Server responded with ${res.status}`);
      }
      setAiReport((await res.json()) as AiPathologyReport);
    } catch (err: any) {
      console.error('AI diagnosis error:', err);
      setAiError(err.message || 'Could not get an AI second opinion.');
    } finally {
      setIsLoadingAi(false);
    }
  };

  const handleSavePhotoToPhone = async () => {
    if (!imageSrc) return;
    const result = await savePhotoToPhoneGallery(imageSrc, buildStemPhotoFilename(fieldId || 'block', 'cut'));
    if (result.saved) {
      setFeedback(
        result.method === 'folder' && result.folderName
          ? `Photo saved to folder "${result.folderName}".`
          : 'Photo saved to your device.'
      );
    }
  };

  const stemFound = Boolean(cvMetrics?.stemDetected);
  const gradeInfo = CottonCvProcessor.getGradeLabel(cvMetrics?.severityGrade ?? 0);
  const gradeShort = gradeInfo.label.replace(/^Grade \d:\s*/, '').replace(/\s*\(.*\)$/, '');
  const displayImage = (() => {
    if (!masks) return imageSrc;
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
        return imageSrc;
    }
  })();

  const primaryBtn =
    'h-14 w-full rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-[17px] font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed';
  const secondaryBtn =
    'h-14 w-full rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-base font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50';
  const requiredTag = (
    <span className="text-xs font-bold text-orange-800 bg-orange-100 px-2 py-0.5 rounded-full">Required</span>
  );

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5">
      {mode.kind === 'new' && <StepBar step={step} />}

      {feedback && (
        <div className="px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-sm font-medium text-green-900 flex items-start gap-2">
          <CheckCircle2 className="w-5 h-5 text-green-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />

      {/* STEP 1: PHOTO */}
      {step === 'photo' && (
        <section className="space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">{imageSrc ? 'Check photo' : 'Take photo'}</h1>
            <p className="mt-1 text-[15px] text-slate-600">
              {imageSrc
                ? 'Make sure the whole cut is sharp and inside the circle.'
                : 'Put the chamber over a fresh cut and line the stem up inside the circle.'}
            </p>
          </div>

          {!isCalibrated && (
            <div className="p-4 rounded-2xl bg-orange-50 border-2 border-orange-300 text-sm text-orange-900 space-y-2">
              <p className="font-semibold">The chamber is not calibrated yet.</p>
              <p>Colour readings are less reliable until you calibrate with the white disc.</p>
              <button type="button" onClick={onOpenChamber} className="font-bold underline underline-offset-2">
                Set up chamber now
              </button>
            </div>
          )}

          {imageSrc ? (
            <>
              <div className="relative aspect-square w-full rounded-3xl bg-slate-950 overflow-hidden">
                <img
                  src={masks?.annotatedDataUrl || imageSrc}
                  alt="Stem cut photo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
                <span
                  className={`absolute top-3 left-3 text-[13px] font-semibold px-3 py-1.5 rounded-full ${
                    isProcessingCv ? 'bg-slate-800 text-white' : stemFound ? 'bg-green-700 text-white' : 'bg-rose-700 text-white'
                  }`}
                >
                  {isProcessingCv ? 'Checking photo...' : stemFound ? 'Stem found' : 'No stem found'}
                </span>
              </div>
              {!isProcessingCv && !stemFound && (
                <p className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">
                  The stem could not be found. Retake with the cut centred in the chamber and the flash on.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setIsCameraOpen(true)} className={secondaryBtn}>
                  <Camera className="w-5 h-5" />
                  <span>Retake</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep('details')}
                  disabled={isProcessingCv || !stemFound}
                  className={primaryBtn}
                >
                  Use this photo
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <button type="button" onClick={() => setIsCameraOpen(true)} className={primaryBtn}>
                <Camera className="w-6 h-6" />
                <span>Open camera</span>
              </button>
              <button type="button" onClick={() => fileInputRef.current?.click()} className={secondaryBtn}>
                <Upload className="w-5 h-5" />
                <span>Upload a photo</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* STEP 2: DETAILS */}
      {step === 'details' && (
        <section className="space-y-5">
          <div className="flex items-center gap-4">
            <img
              src={imageSrc}
              alt=""
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full object-cover border-[3px] border-white ring-1 ring-slate-200 shrink-0"
            />
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">Add details</h1>
              {mode.kind === 'new' && (
                <button type="button" onClick={() => setStep('photo')} className="text-sm font-semibold text-brand-600">
                  Retake photo
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="field-block" className="flex items-center justify-between text-[15px] font-bold text-slate-900">
              <span>Field block ID</span>
              {requiredTag}
            </label>
            <input
              id="field-block"
              type="text"
              value={fieldId}
              onChange={(e) => setFieldId(e.target.value)}
              placeholder="e.g. North 3"
              aria-invalid={showErrors && missingBlock}
              className={`w-full h-12 px-4 rounded-xl bg-white text-base border-2 focus:outline-none focus:border-brand-600 ${
                showErrors && missingBlock ? 'border-rose-500' : 'border-slate-300'
              }`}
            />
            {showErrors && missingBlock && <p className="text-sm text-rose-700">Enter the field block.</p>}
          </div>

          <fieldset className="space-y-1.5">
            <legend className="w-full flex items-center justify-between text-[15px] font-bold text-slate-900 mb-1.5">
              <span>Cut height</span>
              {requiredTag}
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CUT_HEIGHT_OPTIONS.map((opt) => {
                const selected = cutHeight === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCutHeight(opt.value)}
                    className={`h-12 rounded-xl text-sm font-semibold ${
                      selected
                        ? 'bg-brand-600 border-2 border-brand-600 text-white'
                        : `bg-white text-slate-900 ${showErrors && missingCut ? 'border-2 border-rose-500' : 'border border-slate-300'}`
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {showErrors && missingCut && <p className="text-sm text-rose-700">Choose where the stem was cut.</p>}
          </fieldset>

          <div className="pt-1 text-xs font-bold tracking-[0.12em] text-slate-600">OPTIONAL</div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 min-w-0">
              <label htmlFor="growth-stage" className="block text-sm font-semibold text-slate-600">
                Growth stage
              </label>
              <select
                id="growth-stage"
                value={growthStage}
                onChange={(e) => setGrowthStage(e.target.value)}
                className="w-full h-12 px-3 rounded-xl border border-slate-300 bg-white text-[15px] focus:outline-none focus:border-brand-600"
              >
                <option value="">Not recorded</option>
                {GROWTH_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 min-w-0">
              <label htmlFor="cultivar" className="block text-sm font-semibold text-slate-600">
                Cultivar
              </label>
              <input
                id="cultivar"
                type="text"
                value={cultivar}
                onChange={(e) => setCultivar(e.target.value)}
                placeholder="Variety"
                className="w-full h-12 px-3 rounded-xl border border-slate-300 bg-white text-[15px] focus:outline-none focus:border-brand-600"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="notes" className="block text-sm font-semibold text-slate-600">
              Notes
            </label>
            <textarea
              id="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Leaf symptoms, location in block"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-[15px] focus:outline-none focus:border-brand-600 resize-none"
            />
          </div>
          <p className="text-[13px] text-slate-600 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-brand-600 shrink-0" />
            <span>
              {gpsStatus === 'found' && gpsCoords
                ? `GPS tagged: ${gpsCoords.latitude}, ${gpsCoords.longitude}`
                : gpsStatus === 'finding'
                ? 'Finding GPS location...'
                : 'GPS not available. Allow location access to tag it.'}{' '}
              Block and cut height are kept for the next cut.
            </span>
          </p>

          <button type="button" onClick={handleSeeResult} className={primaryBtn}>
            {mode.kind === 'new' ? 'See result' : 'Done'}
          </button>
        </section>
      )}

      {/* STEP 3: RESULT */}
      {step === 'result' && (
        <section className="space-y-4">
          {mode.kind === 'reference' && referencePreset && (
            <div>
              <p className="text-xs font-bold tracking-[0.12em] text-slate-600">REFERENCE EXAMPLE</p>
              <h1 className="text-xl font-extrabold text-slate-900">{referencePreset.name.split(':')[0]}</h1>
            </div>
          )}
          {mode.kind === 'existing' && (
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-xl font-extrabold text-slate-900 truncate">{fieldId || 'Saved cut'}</h1>
              <button type="button" onClick={() => setStep('details')} className="text-sm font-semibold text-brand-600 shrink-0">
                Edit details
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-3xl p-4 flex items-center gap-4">
            <div className="w-28 h-28 rounded-full overflow-hidden bg-slate-950 shrink-0">
              {imageSrc && (
                <img
                  src={masks?.annotatedDataUrl || imageSrc}
                  alt="Stem cut with detected browning marked in red"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              {isProcessingCv || !cvMetrics ? (
                <p className="text-sm text-slate-600 inline-flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" /> Analysing...
                </p>
              ) : stemFound ? (
                <>
                  <span className={`inline-block text-[13px] font-bold px-2.5 py-1 rounded-full border ${gradeInfo.tone}`}>
                    Grade {cvMetrics.severityGrade} of 5
                  </span>
                  <h2 className="text-2xl font-extrabold text-slate-900 leading-tight">{gradeShort}</h2>
                  <p className="font-mono text-[15px] font-bold text-brand-600">
                    {cvMetrics.browningPercentage.toFixed(1)}% VBI
                  </p>
                </>
              ) : (
                <p className="text-sm text-rose-800">No stem detected in this photo.</p>
              )}
            </div>
          </div>

          {stemFound && cvMetrics && (
            <>
              <div className="space-y-1.5">
                <div className="grid grid-cols-6 gap-1" aria-hidden="true">
                  {[0, 1, 2, 3, 4, 5].map((g) => (
                    <div key={g} className={`h-2.5 rounded-full ${g <= cvMetrics.severityGrade ? 'bg-brand-600' : 'bg-slate-200'}`} />
                  ))}
                </div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>0 Clean</span>
                  <span>5 Extreme</span>
                </div>
              </div>

              <div className="bg-brand-50 rounded-2xl px-4 py-3.5 text-[15px] leading-relaxed">
                <p className="font-bold text-slate-900">Pattern: {cvMetrics.presumptiveDiagnosis}</p>
                <p className="text-slate-600">{gradeInfo.description}</p>
                <p className="mt-1 text-[13px] text-slate-600">
                  Computer vision estimate only. Confirm with the protocol or a lab test.
                </p>
              </div>
            </>
          )}

          {/* AI second opinion */}
          {stemFound && (
            <div className="space-y-3">
              {!aiReport && (
                <button
                  type="button"
                  onClick={handleRunAi}
                  disabled={isLoadingAi || (Boolean(user) && !isAiReady)}
                  className="h-12 w-full rounded-xl border border-brand-600 bg-white text-brand-600 text-[15px] font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isLoadingAi ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>
                    {isLoadingAi
                      ? 'Getting AI second opinion...'
                      : !user
                      ? 'Sign in for an AI second opinion'
                      : !isAiReady
                      ? 'AI second opinion unavailable'
                      : 'Get AI second opinion'}
                  </span>
                </button>
              )}
              {aiError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              )}
              {aiReport && (
                <div className="bg-white rounded-2xl border border-brand-200 p-4 space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-bold text-slate-900">
                      <ShieldCheck className="w-5 h-5 text-brand-600" /> AI second opinion
                    </span>
                    <span className="font-mono text-xs font-semibold text-brand-700">
                      {Math.round(aiReport.confidenceScore * 100)}% confidence
                    </span>
                  </div>
                  <div>
                    <p className="text-base font-bold text-slate-900">{aiReport.primaryDiagnosis}</p>
                    <p className="text-xs font-mono italic text-brand-700">{aiReport.pathogenScientificName}</p>
                  </div>
                  <p className="text-slate-700 leading-relaxed">{aiReport.differentialDiagnosisSummary}</p>
                  <details className="group">
                    <summary className="cursor-pointer font-semibold text-brand-600 min-h-11 flex items-center">
                      Tissue detail and suggested actions
                    </summary>
                    <dl className="space-y-1.5 text-slate-700">
                      <div><dt className="inline font-semibold">Xylem ring: </dt><dd className="inline">{aiReport.anatomicalObservations.xylemRingStatus}</dd></div>
                      <div><dt className="inline font-semibold">Pith core: </dt><dd className="inline">{aiReport.anatomicalObservations.pithCoreStatus}</dd></div>
                      <div><dt className="inline font-semibold">Colour and pattern: </dt><dd className="inline">{aiReport.anatomicalObservations.discolorationColorTone} ({aiReport.anatomicalObservations.patternDistribution})</dd></div>
                      <div><dt className="inline font-semibold">Scout action: </dt><dd className="inline">{aiReport.agronomicRecommendations.immediateAction}</dd></div>
                      <div><dt className="inline font-semibold">Cultivar choice: </dt><dd className="inline">{aiReport.agronomicRecommendations.cultivarStrategy}</dd></div>
                      <div><dt className="inline font-semibold">Rotation: </dt><dd className="inline">{aiReport.agronomicRecommendations.rotationAdvice}</dd></div>
                      <div><dt className="inline font-semibold">Sanitation: </dt><dd className="inline">{aiReport.agronomicRecommendations.sanitationHarvestNote}</dd></div>
                    </dl>
                    <p className="mt-2 text-[13px] text-slate-600">AI output. Check with your agronomist before acting on it.</p>
                  </details>
                </div>
              )}
            </div>
          )}

          {/* Advanced analysis */}
          <details className="bg-white border border-slate-200 rounded-2xl group">
            <summary className="cursor-pointer list-none min-h-12 px-4 flex items-center justify-between text-[15px] font-semibold text-slate-600">
              <span>Advanced: heatmap, xylem ROI, colour, calibrate CV</span>
              <ChevronDown className="w-5 h-5 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-4 pb-4 space-y-4">
              <div className="flex gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
                {(
                  [
                    ['annotated', 'Detection'],
                    ['original', 'Raw photo'],
                    ['heatmap', 'Heatmap'],
                    ['xylem', 'Xylem ROI'],
                    ['lesion', 'Lesion mask']
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setViewMode(value)}
                    className={`shrink-0 whitespace-nowrap px-3 py-2 text-sm font-semibold rounded-lg ${
                      viewMode === value ? 'bg-white text-brand-700 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative aspect-square w-full bg-slate-950 rounded-2xl overflow-hidden">
                {imageSrc && (
                  <img src={displayImage} alt="Stem cut analysis view" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                )}
              </div>
              {cvMetrics?.stemDetected && (
                <dl className="grid grid-cols-2 gap-3 text-center">
                  <div className="bg-slate-50 rounded-xl p-3">
                    <dt className="text-xs font-semibold text-slate-600">Pith invasion</dt>
                    <dd className="text-xl font-bold font-mono">{(cvMetrics.pithInvasionRatio * 100).toFixed(0)}%</dd>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3">
                    <dt className="text-xs font-semibold text-slate-600">Ring concentricity</dt>
                    <dd className="text-xl font-bold font-mono">{(cvMetrics.concentricityScore * 100).toFixed(0)}%</dd>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3">
                    <dt className="text-xs font-semibold text-slate-600">
                      Occluded area {cvMetrics.scaleIsAssumed ? `(assumed ${cvMetrics.estimatedDiameterMm.toFixed(0)} mm)` : ''}
                    </dt>
                    <dd className="text-xl font-bold font-mono">{cvMetrics.occludedAreaMm2} mm²</dd>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3">
                    <dt className="text-xs font-semibold text-slate-600">CV heuristic score</dt>
                    <dd className="text-xl font-bold font-mono">{Math.round(cvMetrics.confidence * 100)}%</dd>
                  </div>
                </dl>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSavePhotoToPhone}
                  className="h-11 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
                >
                  <HardDriveDownload className="w-4 h-4" /> Save photo to phone
                </button>
                <button
                  type="button"
                  onClick={() => setIsCalibrationOpen(true)}
                  className="h-11 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
                >
                  <Sliders className="w-4 h-4" /> Calibrate CV
                </button>
              </div>
              {colorAnalysis && cvMetrics?.stemDetected && <CielabSpectralAnalysis colorAnalysis={colorAnalysis} />}
            </div>
          </details>

          {/* Actions */}
          {mode.kind === 'new' && (
            <div className="space-y-2 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={handleSaveNext} disabled={!stemFound || isSaving} className={secondaryBtn}>
                  Save, next cut
                </button>
                <button type="button" onClick={handleSaveFinish} disabled={!stemFound || isSaving} className={primaryBtn}>
                  {isSaving ? 'Saving...' : 'Save and finish'}
                </button>
              </div>
              <p className="text-center text-[13px] text-slate-600">
                {user ? 'Saves to this device and the shared database.' : 'Saves to this device. Sign in to share.'}
              </p>
            </div>
          )}
          {mode.kind === 'existing' && (
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button type="button" onClick={onBack} className={secondaryBtn}>
                Back
              </button>
              <button type="button" onClick={handleSaveFinish} disabled={!stemFound || isSaving} className={primaryBtn}>
                {isSaving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          )}
          {mode.kind === 'reference' && (
            <button type="button" onClick={onBack} className={secondaryBtn}>
              Back to examples
            </button>
          )}
        </section>
      )}

      <CalibrationDrawer
        isOpen={isCalibrationOpen}
        onClose={() => setIsCalibrationOpen(false)}
        config={cvConfig}
        onChangeConfig={setCvConfig}
      />
      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={(dataUrl) => {
          setIsCameraOpen(false);
          void acceptNewPhoto(dataUrl, 'cam');
        }}
      />
    </div>
  );
};
