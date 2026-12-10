import React, { useState, useEffect } from 'react';
import { TopBar } from './components/TopBar';
import { StemInspector } from './components/StemInspector';
import { BatchScout } from './components/BatchScout';
import { EpidemiologyAnalytics } from './components/EpidemiologyAnalytics';
import { FieldProtocolGuide } from './components/FieldProtocolGuide';
import { ChamberCalibrationModal } from './components/ChamberCalibrationModal';
import { StemSampleRecord } from './types/stem';
import { PhoneSensorProfile, DEFAULT_SENSOR_PROFILE } from './types/chamber';
import { getPresetStemSamples } from './data/presetSamples';
import { CottonCvProcessor, DEFAULT_CALIBRATION } from './utils/stemCvEngine';

export default function App() {
  const [activeTab, setActiveTab] = useState<'inspector' | 'batch' | 'epidemiology' | 'protocol'>('inspector');
  const [samples, setSamples] = useState<StemSampleRecord[]>([]);
  const [inspectedSample, setInspectedSample] = useState<StemSampleRecord | null>(null);
  const [isAiReady, setIsAiReady] = useState<boolean>(true);
  const [isChamberModalOpen, setIsChamberModalOpen] = useState(false);
  const [sensorProfile, setSensorProfile] = useState<PhoneSensorProfile>(() => {
    const saved = localStorage.getItem('cotton_phone_sensor_profile');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return DEFAULT_SENSOR_PROFILE;
  });

  const handleSaveSensorProfile = (newProfile: PhoneSensorProfile) => {
    setSensorProfile(newProfile);
    localStorage.setItem('cotton_phone_sensor_profile', JSON.stringify(newProfile));
  };

  // Check health and initialize initial sample set
  useEffect(() => {
    // Health check
    fetch('/api/health')
      .then((res) => res.json())
      .then((data) => {
        setIsAiReady(Boolean(data.geminiConfigured));
      })
      .catch(() => {
        setIsAiReady(false);
      });

    // Seed the 5 real stem cuts for immediate Batch Scout & Epidemiology analytics
    const seedInitialSamples = async () => {
      const presets = getPresetStemSamples().filter((p) => p.isRealSample);
      const initialSeed: StemSampleRecord[] = [];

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

          const { metrics, masks, colorAnalysis } = await CottonCvProcessor.analyzeImage(img, DEFAULT_CALIBRATION);

          initialSeed.push({
            id: `seed-${p.id}`,
            filename: `${p.id}.png`,
            thumbnailUrl: masks.annotatedDataUrl,
            sourceImageUrl: p.dataUrl,
            timestamp: new Date(Date.now() - (presets.length - i) * 120000).toISOString(),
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
          console.error('Failed to process real stem seed:', p.id, err);
        }
      }

      setSamples(initialSeed);
    };

    seedInitialSamples();
  }, []);

  const handleSaveToSurvey = (sample: StemSampleRecord) => {
    setSamples((prev) => [sample, ...prev]);
  };

  const handleAddBatchSamples = (newSamples: StemSampleRecord[]) => {
    setSamples((prev) => [...newSamples, ...prev]);
  };

  const handleClearSamples = () => {
    if (confirm('Clear all recorded stem samples from the current survey session?')) {
      setSamples([]);
    }
  };

  const handleSelectSampleForInspection = (sample: StemSampleRecord) => {
    setInspectedSample(sample);
    setActiveTab('inspector');
  };

  const handleExportCsv = () => {
    if (samples.length === 0) {
      alert('No stem cut records to export.');
      return;
    }

    const headers = [
      'Sample ID',
      'Filename',
      'Field Block',
      'Cultivar',
      'Cut Elevation',
      'Growth Stage',
      'Severity Grade (0-5)',
      'Vascular Browning Index (%)',
      'Pith Invasion Ratio',
      'Ring Concentricity',
      'Presumptive Diagnosis',
      'Confidence Score',
      'Timestamp',
      'Latitude',
      'Longitude',
      'Scout Notes'
    ];

    const rows = samples.map((s) => [
      `"${s.id}"`,
      `"${s.filename}"`,
      `"${s.fieldId}"`,
      `"${s.cultivar}"`,
      `"${s.cutHeight}"`,
      `"${s.growthStage}"`,
      s.cvMetrics.severityGrade,
      s.cvMetrics.browningPercentage.toFixed(2),
      s.cvMetrics.pithInvasionRatio.toFixed(2),
      s.cvMetrics.concentricityScore.toFixed(2),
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
          <EpidemiologyAnalytics samples={samples} />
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
