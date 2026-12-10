import React, { useState, useEffect } from 'react';
import { TopBar } from './components/TopBar';
import { StemInspector } from './components/StemInspector';
import { BatchScout } from './components/BatchScout';
import { EpidemiologyAnalytics } from './components/EpidemiologyAnalytics';
import { FieldProtocolGuide } from './components/FieldProtocolGuide';
import { ChamberCalibrationModal } from './components/ChamberCalibrationModal';
import { StemSampleRecord } from './types/stem';
import { PhoneSensorProfile, DEFAULT_SENSOR_PROFILE } from './types/chamber';
import {
  loadSurveySamples,
  saveSurveySamples,
  clearStoredSurveySamples
} from './utils/surveyStorage';

export default function App() {
  const [activeTab, setActiveTab] = useState<'inspector' | 'batch' | 'epidemiology' | 'protocol'>('inspector');
  const [samples, setSamples] = useState<StemSampleRecord[]>([]);
  const [hasLoadedStorage, setHasLoadedStorage] = useState<boolean>(false);
  const [inspectedSample, setInspectedSample] = useState<StemSampleRecord | null>(null);
  const [isAiReady, setIsAiReady] = useState<boolean>(true);
  const [isChamberModalOpen, setIsChamberModalOpen] = useState(false);
  const [sensorProfile, setSensorProfile] = useState<PhoneSensorProfile>(() => {
    const saved = localStorage.getItem('cotton_phone_sensor_profile');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Migrate older profiles lacking explicit source field
        if (!parsed.source) {
          return DEFAULT_SENSOR_PROFILE;
        }
        return parsed;
      } catch {
        // fallback to uncalibrated unity
      }
    }
    return DEFAULT_SENSOR_PROFILE;
  });

  const handleSaveSensorProfile = (newProfile: PhoneSensorProfile) => {
    setSensorProfile(newProfile);
    localStorage.setItem('cotton_phone_sensor_profile', JSON.stringify(newProfile));
  };

  // Check backend health and hydrate persisted user survey records (starts empty if none saved)
  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data) => {
        setIsAiReady(Boolean(data.geminiConfigured));
      })
      .catch(() => {
        setIsAiReady(false);
      });

    loadSurveySamples().then((persisted) => {
      if (persisted.length > 0) {
        setSamples(persisted);
      }
      setHasLoadedStorage(true);
    });
  }, []);

  // Persist survey observations across page refreshes via IndexedDB
  useEffect(() => {
    if (!hasLoadedStorage) return;
    saveSurveySamples(samples);
  }, [samples, hasLoadedStorage]);

  const handleSaveToSurvey = (sample: StemSampleRecord) => {
    setSamples((prev) => [sample, ...prev]);
  };

  const handleAddBatchSamples = (newSamples: StemSampleRecord[]) => {
    setSamples((prev) => [...newSamples, ...prev]);
  };

  const handleClearSamples = () => {
    setSamples([]);
    setInspectedSample(null);
    clearStoredSurveySamples();
  };

  const handleSelectSampleForInspection = (sample: StemSampleRecord) => {
    setInspectedSample(sample);
    setActiveTab('inspector');
  };

  // Exclude synthetic demo records from Epidemiology analytics when mixing with real observations
  const realOrFieldSamples = samples.filter((s) => s.sampleOrigin !== 'synthetic_demo');
  const epidemiologySamples = realOrFieldSamples.length > 0 ? realOrFieldSamples : samples;

  const handleExportCsv = () => {
    const exportSet = realOrFieldSamples.length > 0 ? realOrFieldSamples : samples;
    if (exportSet.length === 0) {
      return;
    }

    const headers = [
      'Sample ID',
      'Filename',
      'Sample Origin',
      'Field Block',
      'Cultivar',
      'Cut Elevation',
      'Growth Stage',
      'Severity Grade (0-5)',
      'Vascular Browning Index (%)',
      'Pith Invasion Ratio',
      'Ring Concentricity',
      'Occluded Area (mm2)',
      'Scale Basis',
      'White Balance Calibrated',
      'Presumptive Diagnosis',
      'Heuristic / AI Score',
      'Timestamp',
      'Latitude',
      'Longitude',
      'Scout Notes'
    ];

    const rows = exportSet.map((s) => [
      `"${s.id}"`,
      `"${s.filename}"`,
      `"${s.sampleOrigin || 'field_survey'}"`,
      `"${s.fieldId}"`,
      `"${s.cultivar}"`,
      `"${s.cutHeight}"`,
      `"${s.growthStage}"`,
      s.cvMetrics.severityGrade,
      s.cvMetrics.browningPercentage.toFixed(2),
      s.cvMetrics.pithInvasionRatio.toFixed(2),
      s.cvMetrics.concentricityScore.toFixed(2),
      s.cvMetrics.occludedAreaMm2.toFixed(1),
      `"${s.cvMetrics.scaleIsAssumed ? `Assumed ${s.cvMetrics.estimatedDiameterMm}mm` : `Calibrated ${s.cvMetrics.estimatedDiameterMm}mm`}"`,
      s.cvMetrics.calibrationApplied ? 'Yes' : 'No',
      `"${s.aiReport?.primaryDiagnosis || s.cvMetrics.presumptiveDiagnosis}"`,
      (s.aiReport?.confidenceScore || s.cvMetrics.confidence).toFixed(2),
      `"${s.timestamp}"`,
      s.gpsCoordinates?.latitude || '',
      s.gpsCoordinates?.longitude || '',
      `"${(s.notes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `cotton_vascular_wilt_survey_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportSurvey={handleExportCsv}
        onOpenChamberModal={() => setIsChamberModalOpen(true)}
        hasBatchData={samples.length > 0}
        isAiReady={isAiReady}
        sensorProfile={sensorProfile}
      />

      <main className="flex-1 pb-16">
        {activeTab === 'inspector' && (
          <StemInspector
            onSaveToSurvey={handleSaveToSurvey}
            isAiReady={isAiReady}
            inspectedSample={inspectedSample}
            sensorProfile={sensorProfile}
            onSaveSensorProfile={handleSaveSensorProfile}
          />
        )}

        {activeTab === 'batch' && (
          <BatchScout
            samples={samples}
            onAddSamples={handleAddBatchSamples}
            onClearSamples={handleClearSamples}
            onSelectSampleForInspection={handleSelectSampleForInspection}
            onExportCsv={handleExportCsv}
            sensorProfile={sensorProfile}
          />
        )}

        {activeTab === 'epidemiology' && (
          <EpidemiologyAnalytics samples={epidemiologySamples} />
        )}

        {activeTab === 'protocol' && (
          <FieldProtocolGuide />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">CottonStem AI Diagnostic Suite</span>
            <span aria-hidden="true">·</span>
            <span>CRDC &amp; USDA Vascular Browning Protocol</span>
          </div>
          <div className="flex items-center gap-4 text-slate-600">
            <span>Edge Computer Vision + Gemini 3.8 Multimodal Diagnostics</span>
          </div>
        </div>
      </footer>

      {/* Global Chamber & White Disc Calibration Modal */}
      <ChamberCalibrationModal
        isOpen={isChamberModalOpen}
        onClose={() => setIsChamberModalOpen(false)}
        activeProfile={sensorProfile}
        onSaveProfile={handleSaveSensorProfile}
      />
    </div>
  );
}
