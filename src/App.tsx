import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { TopBar } from './components/TopBar';
import { StemInspector } from './components/StemInspector';
import { BatchScout } from './components/BatchScout';
import { EpidemiologyAnalytics } from './components/EpidemiologyAnalytics';
import { FieldProtocolGuide } from './components/FieldProtocolGuide';
import { ChamberCalibrationModal } from './components/ChamberCalibrationModal';
import { AuthModal } from './components/AuthModal';
import { StemSampleRecord } from './types/stem';
import { PhoneSensorProfile, DEFAULT_SENSOR_PROFILE } from './types/chamber';
import { auth, signOutUser } from './firebase';
import {
  syncUserProfileDoc,
  subscribeToCentralSamples,
  uploadSampleToCentralDb,
  fetchFullPhotoFromCentralDb,
  deleteSampleFromCentralDb
} from './utils/centralCloudRepository';
import {
  getAutoSaveToLocalDrive,
  setAutoSaveToLocalDrive,
  getSelectedFolderName,
  pickLocalPhotoFolder,
  savePhotoToPhoneGallery
} from './utils/localPhotoDrive';
import {
  loadSurveySamples,
  saveSurveySamples,
  clearStoredSurveySamples
} from './utils/surveyStorage';

export default function App() {
  const [activeTab, setActiveTab] = useState<'inspector' | 'batch' | 'epidemiology' | 'protocol'>('inspector');
  const [localSamples, setLocalSamples] = useState<StemSampleRecord[]>([]);
  const [cloudSamples, setCloudSamples] = useState<StemSampleRecord[]>([]);
  const [hasLoadedStorage, setHasLoadedStorage] = useState<boolean>(false);
  const [inspectedSample, setInspectedSample] = useState<StemSampleRecord | null>(null);
  const [isAiReady, setIsAiReady] = useState<boolean>(true);
  const [isChamberModalOpen, setIsChamberModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Firebase Auth & Central Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  // Local phone/device drive save preferences
  const [autoSaveLocal, setAutoSaveLocal] = useState<boolean>(() => getAutoSaveToLocalDrive());
  const [localFolderName, setLocalFolderName] = useState<string | null>(() => getSelectedFolderName());

  const [sensorProfile, setSensorProfile] = useState<PhoneSensorProfile>(() => {
    const saved = localStorage.getItem('cotton_phone_sensor_profile');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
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

  const handleToggleAutoSaveLocal = (enabled: boolean) => {
    setAutoSaveLocal(enabled);
    setAutoSaveToLocalDrive(enabled);
  };

  const handlePickLocalFolder = async () => {
    const folder = await pickLocalPhotoFolder();
    if (folder) {
      setLocalFolderName(folder);
      setAutoSaveLocal(true);
      setAutoSaveToLocalDrive(true);
    }
  };

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Sync user profile and subscribe to Central Cloud Repository ONLY when authenticated
  const userUid = user?.uid || null;
  useEffect(() => {
    if (!authReady || !user || !userUid) {
      setCloudSamples([]);
      return;
    }

    setCloudNotice(null);
    void syncUserProfileDoc(user).catch((err) => {
      console.warn('User profile sync warning:', err);
    });

    const unsubscribe = subscribeToCentralSamples(
      (items) => {
        setCloudSamples(items);
      },
      (err) => {
        console.error('Central database subscription error:', err);
        const permissionDenied = /permission/i.test(err.message || '');
        setCloudNotice(
          permissionDenied
            ? 'Your account is awaiting approval for the shared database. Local photos remain saved on your device.'
            : 'Unable to sync central database right now. Local photos remain saved on your device.'
        );
      },
      60
    );

    return unsubscribe;
  }, [authReady, userUid]);

  // Check backend health and hydrate locally persisted samples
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
        setLocalSamples(persisted);
      }
      setHasLoadedStorage(true);
    });
  }, []);

  // Persist local survey observations across refreshes via IndexedDB
  useEffect(() => {
    if (!hasLoadedStorage) return;
    saveSurveySamples(localSamples);
  }, [localSamples, hasLoadedStorage]);

  // Merge Central Cloud DB records + local device records (deduplicated by id)
  const samples = useMemo(() => {
    const map = new Map<string, StemSampleRecord>();

    for (const cloudItem of cloudSamples) {
      map.set(cloudItem.id, cloudItem);
    }

    for (const localItem of localSamples) {
      const existingCloud = map.get(localItem.id);
      if (existingCloud) {
        // Keep cloud sync metadata while preserving local full-res image & masks if cached on this device
        map.set(localItem.id, {
          ...existingCloud,
          sourceImageUrl: localItem.sourceImageUrl || existingCloud.sourceImageUrl,
          masks: localItem.masks || existingCloud.masks,
          colorAnalysis: localItem.colorAnalysis || existingCloud.colorAnalysis,
          aiReport: localItem.aiReport || existingCloud.aiReport,
          localDeviceSaved: Boolean(localItem.localDeviceSaved || existingCloud.localDeviceSaved),
          cloudSynced: true
        });
      } else {
        map.set(localItem.id, localItem);
      }
    }

    return Array.from(map.values()).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [cloudSamples, localSamples]);

  const pendingSyncSamples = useMemo(
    () =>
      localSamples.filter(
        (s) => !s.cloudSynced && s.sampleOrigin === 'field_survey' && !cloudSamples.some((c) => c.id === s.id)
      ),
    [localSamples, cloudSamples]
  );

  // Upload a single record to Central Cloud DB (when signed in)
  const uploadRecordsToCloud = useCallback(
    async (recordsToUpload: StemSampleRecord[], activeUser: User) => {
      if (recordsToUpload.length === 0) return;
      setIsSyncingCloud(true);
      setCloudNotice(null);

      const syncedIds = new Set<string>();
      for (const rec of recordsToUpload) {
        try {
          await uploadSampleToCentralDb(rec, activeUser);
          syncedIds.add(rec.id);
        } catch (err) {
          console.error('Central DB upload failed for sample:', rec.id, err);
          setCloudNotice('One or more photos could not upload to the central database. They remain saved locally.');
        }
      }

      if (syncedIds.size > 0) {
        setLocalSamples((prev) =>
          prev.map((item) =>
            syncedIds.has(item.id)
              ? {
                  ...item,
                  cloudSynced: true,
                  hasFullPhoto: true,
                  ownerId: activeUser.uid,
                  uploaderName: activeUser.displayName || activeUser.email?.split('@')[0] || 'Field Scout'
                }
              : item
          )
        );
      }

      setIsSyncingCloud(false);
    },
    []
  );

  // Auto-sync any pending local field uploads once a user signs in
  const autoSyncedUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authReady || !user || !hasLoadedStorage) return;
    if (autoSyncedUidRef.current === user.uid) return;
    autoSyncedUidRef.current = user.uid;
    if (pendingSyncSamples.length > 0) {
      void uploadRecordsToCloud(pendingSyncSamples, user);
    }
  }, [authReady, user, hasLoadedStorage, pendingSyncSamples, uploadRecordsToCloud]);

  const handleSignIn = () => {
    setCloudNotice(null);
    setIsAuthModalOpen(true);
  };

  const handleSignOut = async () => {
    autoSyncedUidRef.current = null;
    await signOutUser();
  };

  const handleSyncPendingToCloud = async () => {
    if (!user) {
      await handleSignIn();
      return;
    }
    if (pendingSyncSamples.length > 0) {
      await uploadRecordsToCloud(pendingSyncSamples, user);
    }
  };

  const handleSaveToSurvey = useCallback(
    async (sample: StemSampleRecord): Promise<{ cloudSynced: boolean }> => {
      setLocalSamples((prev) => {
        const filtered = prev.filter((item) => item.id !== sample.id);
        return [sample, ...filtered];
      });

      if (user) {
        setIsSyncingCloud(true);
        try {
          const uploaded = await uploadSampleToCentralDb(sample, user);
          setLocalSamples((prev) =>
            prev.map((item) => (item.id === sample.id ? { ...item, ...uploaded, cloudSynced: true } : item))
          );
          setIsSyncingCloud(false);
          return { cloudSynced: true };
        } catch (err) {
          console.error('Central cloud save failed:', err);
          setCloudNotice('Saved locally on device, but central cloud upload failed. Retry when online.');
          setIsSyncingCloud(false);
          return { cloudSynced: false };
        }
      }

      return { cloudSynced: false };
    },
    [user]
  );

  const handleAddBatchSamples = useCallback(
    async (newSamples: StemSampleRecord[]) => {
      setLocalSamples((prev) => [...newSamples, ...prev]);

      if (user) {
        await uploadRecordsToCloud(newSamples, user);
      }
    },
    [user, uploadRecordsToCloud]
  );

  const handleClearLocalSamples = () => {
    setLocalSamples([]);
    setInspectedSample(null);
    clearStoredSurveySamples();
  };

  const handleDeleteSample = async (sample: StemSampleRecord) => {
    setLocalSamples((prev) => prev.filter((s) => s.id !== sample.id));
    if (inspectedSample?.id === sample.id) {
      setInspectedSample(null);
    }

    if (sample.cloudSynced && user) {
      try {
        await deleteSampleFromCentralDb(sample.id, sample.hasFullPhoto);
      } catch (err) {
        console.error('Failed to delete sample from Central DB:', err);
        setCloudNotice('Only the uploader or admin can delete a photo from the Central Database.');
      }
    }
  };

  const handleSelectSampleForInspection = async (sample: StemSampleRecord) => {
    let enrichedSample = sample;

    // Fetch full-resolution photo on demand from Central DB when inspecting a cloud record
    if (sample.cloudSynced && sample.hasFullPhoto && !sample.sourceImageUrl && user) {
      try {
        const fullPhotoUrl = await fetchFullPhotoFromCentralDb(sample.id);
        if (fullPhotoUrl) {
          enrichedSample = { ...sample, sourceImageUrl: fullPhotoUrl };
        }
      } catch (err) {
        console.warn('Unable to fetch full photo from Central DB, using preview:', err);
      }
    }

    setInspectedSample(enrichedSample);
    setActiveTab('inspector');
  };

  const handleDownloadSamplePhotoToPhone = async (sample: StemSampleRecord) => {
    let imageSrc = sample.sourceImageUrl || sample.thumbnailUrl;
    if (sample.cloudSynced && sample.hasFullPhoto && !sample.sourceImageUrl && user) {
      try {
        const fullPhotoUrl = await fetchFullPhotoFromCentralDb(sample.id);
        if (fullPhotoUrl) {
          imageSrc = fullPhotoUrl;
        }
      } catch (err) {
        console.warn('Could not load full photo for download, falling back to thumbnail:', err);
      }
    }
    if (!imageSrc) return;
    await savePhotoToPhoneGallery(imageSrc, sample.filename || `vertigon_${sample.id}.jpg`);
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
      'Central DB Synced',
      'Uploader',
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
      s.cloudSynced ? 'Yes' : 'Local Only',
      `"${s.uploaderName || ''}"`,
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
    link.setAttribute('download', `vertigon_vascular_wilt_survey_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-[#f8f7fc] flex flex-col font-sans text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportSurvey={handleExportCsv}
        onOpenChamberModal={() => setIsChamberModalOpen(true)}
        hasBatchData={samples.length > 0}
        sensorProfile={sensorProfile}
        user={user}
        authReady={authReady}
        pendingSyncCount={pendingSyncSamples.length}
        isSyncingCloud={isSyncingCloud}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      {cloudNotice && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 text-center">
          {cloudNotice}
        </div>
      )}

      <main className="flex-1 pb-16">
        {activeTab === 'inspector' && (
          <StemInspector
            onSaveToSurvey={handleSaveToSurvey}
            isAiReady={isAiReady}
            inspectedSample={inspectedSample}
            sensorProfile={sensorProfile}
            onSaveSensorProfile={handleSaveSensorProfile}
            user={user}
            onSignIn={handleSignIn}
            autoSaveLocal={autoSaveLocal}
            onToggleAutoSaveLocal={handleToggleAutoSaveLocal}
            localFolderName={localFolderName}
            onPickLocalFolder={handlePickLocalFolder}
          />
        )}

        {activeTab === 'batch' && (
          <BatchScout
            samples={samples}
            onAddSamples={handleAddBatchSamples}
            onClearSamples={handleClearLocalSamples}
            onDeleteSample={handleDeleteSample}
            onSelectSampleForInspection={handleSelectSampleForInspection}
            onDownloadPhotoToPhone={handleDownloadSamplePhotoToPhone}
            onExportCsv={handleExportCsv}
            sensorProfile={sensorProfile}
            user={user}
            isSyncingCloud={isSyncingCloud}
            pendingSyncCount={pendingSyncSamples.length}
            onSignIn={handleSignIn}
            onSyncPending={handleSyncPendingToCloud}
            autoSaveLocal={autoSaveLocal}
            onToggleAutoSaveLocal={handleToggleAutoSaveLocal}
            localFolderName={localFolderName}
            onPickLocalFolder={handlePickLocalFolder}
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
            <span className="font-semibold text-slate-800">Vertigon Vascular Diagnostics</span>
            <span aria-hidden="true">·</span>
            <span>CRDC &amp; USDA Vascular Browning Protocol</span>
          </div>
          <div className="flex items-center gap-4 text-slate-600">
            <span>Central Cloud Database + Local Phone Drive Storage</span>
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

      {/* Cloud Database Authentication Modal (Google + Email/Password) */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />
    </div>
  );
}
