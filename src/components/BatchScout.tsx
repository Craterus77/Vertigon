import React, { useState, useRef } from 'react';
import {
  Upload,
  Download,
  Trash2,
  RefreshCw,
  FileSpreadsheet,
  Eye,
  Sparkles,
  Search,
  Cloud,
  CloudOff,
  HardDriveDownload,
  FolderOpen,
  LogIn
} from 'lucide-react';
import { User } from 'firebase/auth';
import { StemSampleRecord } from '../types/stem';
import { PhoneSensorProfile } from '../types/chamber';
import { CottonCvProcessor, DEFAULT_CALIBRATION } from '../utils/stemCvEngine';
import { getPresetStemSamples } from '../data/presetSamples';
import {
  buildStemPhotoFilename,
  savePhotoToLocalDrive,
  supportsLocalDirectoryPicker
} from '../utils/localPhotoDrive';

interface BatchScoutProps {
  samples: StemSampleRecord[];
  onAddSamples: (newSamples: StemSampleRecord[]) => Promise<void> | void;
  onClearSamples: () => void;
  onDeleteSample: (sample: StemSampleRecord) => void;
  onSelectSampleForInspection: (sample: StemSampleRecord) => void;
  onDownloadPhotoToPhone: (sample: StemSampleRecord) => Promise<void>;
  onExportCsv: () => void;
  sensorProfile: PhoneSensorProfile;
  user: User | null;
  isSyncingCloud: boolean;
  pendingSyncCount: number;
  onSignIn: () => void;
  onSyncPending: () => void;
  autoSaveLocal: boolean;
  onToggleAutoSaveLocal: (enabled: boolean) => void;
  localFolderName: string | null;
  onPickLocalFolder: () => void;
}

export const BatchScout: React.FC<BatchScoutProps> = ({
  samples,
  onAddSamples,
  onClearSamples,
  onDeleteSample,
  onSelectSampleForInspection,
  onDownloadPhotoToPhone,
  onExportCsv,
  sensorProfile,
  user,
  isSyncingCloud,
  pendingSyncCount,
  onSignIn,
  onSyncPending,
  autoSaveLocal,
  onToggleAutoSaveLocal,
  localFolderName,
  onPickLocalFolder
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [storageFilter, setStorageFilter] = useState<'all' | 'cloud' | 'local'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Field Metadata defaults for batch
  const [batchFieldId] = useState('Field 14-North (Block B)');
  const [batchCultivar] = useState('Sicot 748B3F');
  const [batchCutHeight] = useState('Cotyledonary node (2.5 cm)');

  // Load the 5 real reference stem cuts
  const handleLoadPresetsBatch = async () => {
    setIsProcessing(true);
    setProgress(10);

    const presets = getPresetStemSamples();
    const records: StemSampleRecord[] = [];

    for (let i = 0; i < presets.length; i++) {
      const p = presets[i];
      if (!p.dataUrl) continue;

      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = p.dataUrl!;
        });

        const { metrics, masks, colorAnalysis } = await CottonCvProcessor.analyzeImage(
          img,
          DEFAULT_CALIBRATION,
          sensorProfile
        );

        records.push({
          id: `${p.isRealSample ? 'real-ref' : 'demo-synth'}-${p.id}-${Date.now()}-${i}`,
          filename: p.isRealSample ? `${p.id}.png` : `synthetic_${p.id}.jpg`,
          thumbnailUrl: masks.annotatedDataUrl,
          sourceImageUrl: p.dataUrl,
          sampleOrigin: p.isRealSample ? 'real_reference' : 'synthetic_demo',
          timestamp: new Date(Date.now() - (presets.length - i) * 60000).toISOString(),
          fieldId: p.fieldId,
          cultivar: p.cultivar,
          cutHeight: p.cutLocation,
          growthStage: p.growthStage,
          cvMetrics: metrics,
          colorAnalysis,
          masks,
          notes: p.clinicalNotes
        });
      } catch (err) {
        console.error('Error processing transect preset:', p.id, err);
      }

      setProgress(Math.round(((i + 1) / presets.length) * 100));
    }

    onAddSamples(records);
    setIsProcessing(false);
  };

  // Process user uploaded multiple files
  const handleMultipleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsProcessing(true);
    setProgress(0);

    const fileList = Array.from(files);
    const newRecords: StemSampleRecord[] = [];

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = dataUrl;
        });

        const { metrics, masks, colorAnalysis } = await CottonCvProcessor.analyzeImage(
          img,
          DEFAULT_CALIBRATION,
          sensorProfile
        );

        let localSaved = false;
        const safeFilename = file.name.endsWith('.jpg') || file.name.endsWith('.jpeg')
          ? file.name
          : buildStemPhotoFilename(batchFieldId, `batch${i + 1}`);

        if (autoSaveLocal) {
          const localRes = await savePhotoToLocalDrive(dataUrl, safeFilename);
          localSaved = localRes.saved;
        }

        newRecords.push({
          id: `batch-${Date.now()}-${i}`,
          filename: safeFilename,
          thumbnailUrl: masks.annotatedDataUrl,
          sourceImageUrl: dataUrl,
          sampleOrigin: 'field_survey',
          timestamp: new Date().toISOString(),
          fieldId: batchFieldId,
          cultivar: batchCultivar,
          cutHeight: batchCutHeight,
          growthStage: 'Peak Boll Fill',
          cvMetrics: metrics,
          colorAnalysis,
          masks,
          localDeviceSaved: localSaved
        });
      } catch (err) {
        console.error('Error processing batch image:', file.name, err);
      }

      setProgress(Math.round(((i + 1) / fileList.length) * 100));
    }

    await onAddSamples(newRecords);
    setIsProcessing(false);
    e.target.value = '';
  };

  const cloudSyncedCount = samples.filter((s) => s.cloudSynced).length;

  // Filtered samples
  const filteredSamples = samples.filter((s) => {
    const matchesSearch =
      s.filename.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.fieldId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (s.uploaderName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.cvMetrics.presumptiveDiagnosis.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesGrade =
      gradeFilter === 'all'
        ? true
        : gradeFilter === 'diseased'
        ? s.cvMetrics.severityGrade > 0
        : gradeFilter === 'healthy'
        ? s.cvMetrics.severityGrade === 0
        : s.cvMetrics.severityGrade === parseInt(gradeFilter, 10);

    const matchesStorage =
      storageFilter === 'all'
        ? true
        : storageFilter === 'cloud'
        ? Boolean(s.cloudSynced)
        : !s.cloudSynced;

    return matchesSearch && matchesGrade && matchesStorage;
  });

  // Calculate field epidemiological statistics
  const total = samples.length;
  const validDetections = samples.filter((s) => s.cvMetrics.stemDetected);
  const diseasedCount = validDetections.filter((s) => s.cvMetrics.severityGrade > 0).length;
  const incidenceRate = validDetections.length > 0 ? (diseasedCount / validDetections.length) * 100 : 0;
  const meanSeverity =
    validDetections.length > 0
      ? validDetections.reduce((acc, s) => acc + s.cvMetrics.severityGrade, 0) / validDetections.length
      : 0;
  const meanVbi =
    validDetections.length > 0
      ? validDetections.reduce((acc, s) => acc + s.cvMetrics.browningPercentage, 0) / validDetections.length
      : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* 1. Header & Batch Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Central Photo Vault &amp; Batch Transect Surveys</h2>
          <p className="text-xs text-slate-500 mt-1">
            Every uploaded stem photo syncs to the central database across deployed devices and saves locally to your phone drive.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleLoadPresetsBatch()}
            disabled={isProcessing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-brand-200 bg-brand-50 text-xs font-semibold text-brand-700 hover:bg-brand-100 shadow-2xs transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-brand-600" />
            <span>Process 5 Real Reference Cuts</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-xs transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Cut Photos</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={handleMultipleUpload}
          />

          {samples.length > 0 && (
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Export CSV</span>
            </button>
          )}

          {samples.length > 0 && (
            <button
              type="button"
              onClick={onClearSamples}
              className="p-2 text-slate-400 hover:text-rose-600 rounded-xl transition-colors"
              title="Clear local device cache"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Central Cloud Database & Local Phone Drive Storage Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0">
              {user ? (
                <Cloud className={`w-4 h-4 ${isSyncingCloud ? 'animate-pulse' : ''}`} />
              ) : (
                <CloudOff className="w-4 h-4 text-amber-600" />
              )}
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900">
                {user ? 'Central Photo Database Active' : 'Connect to Central Photo Database'}
              </div>
              <p className="text-slate-500">
                {user
                  ? `${cloudSyncedCount} centralized photos synced as ${user.displayName || user.email}`
                  : 'Sign in with Google to upload photos to the shared central spot and view team captures.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pendingSyncCount > 0 && (
              <button
                type="button"
                onClick={onSyncPending}
                disabled={isSyncingCloud}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                <span>Sync {pendingSyncCount} Pending</span>
              </button>
            )}
            {!user && (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-brand-600 flex items-center justify-center shrink-0">
              <HardDriveDownload className="w-4 h-4" />
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900">Local Phone Drive Copy</div>
              <p className="text-slate-500">
                {autoSaveLocal
                  ? localFolderName
                    ? `Saving copies directly into local folder "${localFolderName}".`
                    : 'Automatically saving a JPEG copy of every captured/uploaded photo to your phone drive.'
                  : 'Auto-save paused. You can still save any photo to your phone manually below.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleAutoSaveLocal(!autoSaveLocal)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                autoSaveLocal
                  ? 'bg-brand-50 border-brand-300 text-brand-800 hover:bg-brand-100'
                  : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {autoSaveLocal ? 'Auto-Save: ON' : 'Auto-Save: OFF'}
            </button>
            {supportsLocalDirectoryPicker() && (
              <button
                type="button"
                onClick={onPickLocalFolder}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-brand-50 hover:border-brand-200 text-xs font-semibold text-slate-700 transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-brand-600" />
                <span>Folder</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Progress Bar for batch processing */}
      {isProcessing && (
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2">
          <div className="flex justify-between text-xs font-medium text-slate-700">
            <span className="flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-brand-600" />
              <span>Segmenting batch stem cuts through Computer Vision pipeline...</span>
            </span>
            <span className="font-mono">{progress}%</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
            <div
              className="bg-brand-600 h-2 rounded-full transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* 2. Field Epidemiological Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Survey Sample Size
          </span>
          <div className="text-3xl font-bold font-mono text-slate-900 tabular-nums mt-1">
            {total} <span className="text-xs font-sans font-normal text-slate-400">stems</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {validDetections.length} valid cross-sections detected
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Disease Incidence Rate
          </span>
          <div className="text-3xl font-bold font-mono text-brand-600 tabular-nums mt-1">
            {incidenceRate.toFixed(1)}%
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {diseasedCount} infected stems (Grade ≥ 1)
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Mean Severity Grade
          </span>
          <div className="text-3xl font-bold font-mono text-slate-900 tabular-nums mt-1">
            {meanSeverity.toFixed(2)} <span className="text-xs font-sans font-normal text-slate-400">/ 5.0</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            CRDC / USDA vascular scale
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Mean Vascular Browning
          </span>
          <div className="text-3xl font-bold font-mono text-slate-900 tabular-nums mt-1">
            {meanVbi.toFixed(1)}%
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            Average xylem ring occlusion
          </span>
        </div>
      </div>

      {/* 3. Filter Bar & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by sample ID, field, diagnosis..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-brand-600 text-slate-900"
          />
        </div>

        {/* Filter Segmented Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs overflow-x-auto">
            <button
              type="button"
              onClick={() => setStorageFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                storageFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Storage
            </button>
            <button
              type="button"
              onClick={() => setStorageFilter('cloud')}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                storageFilter === 'cloud' ? 'bg-white text-brand-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Central DB
            </button>
            <button
              type="button"
              onClick={() => setStorageFilter('local')}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                storageFilter === 'local' ? 'bg-white text-amber-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Local Pending
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs overflow-x-auto">
            <button
              type="button"
              onClick={() => setGradeFilter('all')}
              className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                gradeFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Cuts
            </button>
            <button
              type="button"
              onClick={() => setGradeFilter('diseased')}
              className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                gradeFilter === 'diseased' ? 'bg-white text-brand-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Infected (Grades 1–5)
            </button>
            <button
              type="button"
              onClick={() => setGradeFilter('healthy')}
              className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                gradeFilter === 'healthy' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Healthy (Grade 0)
            </button>
          </div>
        </div>
      </div>

      {/* 4. Data Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {filteredSamples.length === 0 ? (
          <div className="text-center py-16 px-4">
            <FileSpreadsheet className="w-12 h-12 mx-auto text-slate-300 mb-3" />
            <h3 className="text-base font-bold text-slate-800">No Stem Samples in Current Survey</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">
              Real field surveys start clean without synthetic data. Upload cut photos from your field scouting, or batch-process the 5 uploaded real stem cuts.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => handleLoadPresetsBatch()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Process 5 Real Stem Cuts</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Field Photos</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Cut Preview</th>
                  <th className="py-3 px-4">Sample ID / Field</th>
                  <th className="py-3 px-4">Storage &amp; Origin</th>
                  <th className="py-3 px-4">Cut Elevation</th>
                  <th className="py-3 px-4 text-center">CRDC Grade</th>
                  <th className="py-3 px-4 text-right">VBI %</th>
                  <th className="py-3 px-4">Presumptive Diagnosis</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSamples.map((sample) => {
                  const grade = sample.cvMetrics.severityGrade;
                  const vbi = sample.cvMetrics.browningPercentage;
                  const canDelete =
                    !sample.cloudSynced ||
                    (user != null &&
                      (sample.ownerId === user.uid || user.email === 'wattsyfb@gmail.com'));

                  let badgeTone = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                  if (grade === 1) badgeTone = 'bg-lime-50 text-lime-800 border-lime-200';
                  if (grade === 2) badgeTone = 'bg-amber-50 text-amber-800 border-amber-200';
                  if (grade === 3) badgeTone = 'bg-orange-50 text-orange-800 border-orange-200';
                  if (grade >= 4) badgeTone = 'bg-rose-50 text-rose-800 border-rose-200';

                  const originLabel =
                    sample.sampleOrigin === 'synthetic_demo'
                      ? 'Synthetic Demo'
                      : sample.sampleOrigin === 'real_reference'
                      ? 'Real Ref Cut'
                      : 'Field Survey';
                  const originTone =
                    sample.sampleOrigin === 'synthetic_demo'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : sample.sampleOrigin === 'real_reference'
                      ? 'bg-sky-50 text-sky-700 border-sky-200'
                      : 'bg-brand-50 text-brand-700 border-brand-200';

                  return (
                    <tr
                      key={sample.id}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      onClick={() => onSelectSampleForInspection(sample)}
                    >
                      <td className="py-2.5 px-4">
                        <div className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                          <img
                            src={sample.thumbnailUrl}
                            alt={sample.filename}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </td>

                      <td className="py-2.5 px-4">
                        <span className="font-semibold text-slate-900 block">{sample.filename}</span>
                        <span className="text-[11px] text-slate-500">
                          {sample.fieldId} · {sample.cultivar}
                          {sample.uploaderName ? ` · by ${sample.uploaderName}` : ''}
                        </span>
                      </td>

                      <td className="py-2.5 px-4">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold border ${originTone}`}>
                            {originLabel}
                          </span>
                          {sample.cloudSynced ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-brand-50 text-brand-700 border border-brand-200">
                              <Cloud className="w-2.5 h-2.5" />
                              <span>Central DB</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              <CloudOff className="w-2.5 h-2.5" />
                              <span>Local</span>
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-4 text-slate-600">{sample.cutHeight}</td>

                      <td className="py-2.5 px-4 text-center">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeTone}`}>
                          Grade {grade}
                        </span>
                      </td>

                      <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {vbi.toFixed(1)}%
                      </td>

                      <td className="py-2.5 px-4">
                        <span className="font-medium text-slate-800 block">
                          {sample.cvMetrics.presumptiveDiagnosis.split('(')[0]}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          Heuristic: {Math.round(sample.cvMetrics.confidence * 100)}%
                        </span>
                      </td>

                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDownloadPhotoToPhone(sample);
                            }}
                            className="p-1.5 text-slate-400 hover:text-brand-700 hover:bg-brand-50 rounded-lg transition-colors"
                            title="Save photo to phone drive"
                          >
                            <HardDriveDownload className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectSampleForInspection(sample);
                            }}
                            className="p-1.5 text-slate-400 hover:text-brand-700 hover:bg-brand-50 rounded-lg transition-colors"
                            title="Open in Stem Inspector"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteSample(sample);
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete sample"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
