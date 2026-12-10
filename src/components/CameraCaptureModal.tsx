import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Camera, RefreshCw, X, AlertCircle, Zap, Focus } from 'lucide-react';
import {
  CameraHardwareStatus,
  enableCameraFlashAndAutofocus,
  triggerCameraRefocus,
  stopCameraStreamSafely
} from '../utils/cameraHardware';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  onClose,
  onCapture
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [hwStatus, setHwStatus] = useState<CameraHardwareStatus>({
    torchSupported: false,
    torchActive: false,
    focusMode: 'auto',
    canRefocus: false
  });
  const [focusIndicator, setFocusIndicator] = useState<{ x: number; y: number } | null>(null);

  const engageHardwareControls = useCallback(async (targetStream: MediaStream) => {
    const status = await enableCameraFlashAndAutofocus(targetStream);
    setHwStatus(status);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      if (stream) {
        stopCameraStreamSafely(stream);
        setStream(null);
      }
      setFocusIndicator(null);
      return;
    }

    let activeStream: MediaStream | null = null;
    let cancelled = false;
    setIsInitializing(true);
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera is not available in this browser. Please upload a photo instead.');
      setIsInitializing(false);
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 1280 }
        },
        audio: false
      })
      .then((mediaStream) => {
        if (cancelled) {
          stopCameraStreamSafely(mediaStream);
          return;
        }
        activeStream = mediaStream;
        // The <video> element is only mounted once initialisation finishes,
        // so the stream is attached in the effect below rather than here.
        setStream(mediaStream);
        setIsInitializing(false);
        void engageHardwareControls(mediaStream);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Camera access error:', err);
        setErrorMsg('Unable to access camera. Please allow camera permissions or upload a photo.');
        setIsInitializing(false);
      });

    return () => {
      cancelled = true;
      if (activeStream) {
        stopCameraStreamSafely(activeStream);
      }
    };
  }, [isOpen, engageHardwareControls]);

  // Attach the live stream once the <video> element is mounted
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream || isInitializing || errorMsg) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    video
      .play()
      .then(() => {
        // Re-assert torch ON and continuous AF once frames are actively playing (required on some Android devices)
        void engageHardwareControls(stream);
      })
      .catch((err) => console.warn('Video playback error:', err));
  }, [stream, isInitializing, errorMsg, engageHardwareControls]);

  if (!isOpen) return null;

  const handleViewportTapFocus = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stream || isInitializing || errorMsg) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;

    setFocusIndicator({ x: relX * 100, y: relY * 100 });
    void triggerCameraRefocus(stream, { x: relX, y: relY });
    window.setTimeout(() => {
      setFocusIndicator(null);
    }, 900);
  };

  const handleManualRefocus = () => {
    if (!stream) return;
    setFocusIndicator({ x: 50, y: 50 });
    void triggerCameraRefocus(stream, { x: 0.5, y: 0.5 }).then(() => {
      void engageHardwareControls(stream);
    });
    window.setTimeout(() => {
      setFocusIndicator(null);
    }, 900);
  };

  const handleSnap = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    // No frame yet (stream still starting): ignore the press rather than save a blank image
    if (!video.videoWidth || !video.videoHeight) {
      console.warn('Capture ignored: camera has not produced a frame yet.');
      return;
    }
    const canvas = document.createElement('canvas');
    // Crop a square region centered on video
    const minDim = Math.min(video.videoWidth, video.videoHeight);
    canvas.width = minDim;
    canvas.height = minDim;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sx = (video.videoWidth - minDim) / 2;
    const sy = (video.videoHeight - minDim) / 2;

    ctx.drawImage(video, sx, sy, minDim, minDim, 0, 0, minDim, minDim);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

    stopCameraStreamSafely(stream);
    onCapture(dataUrl);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between text-white">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-brand-300" />
            <span className="text-sm font-semibold">Macro Stem Alignment Capture</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewport (tap anywhere to trigger autofocus) */}
        <div
          onClick={handleViewportTapFocus}
          className="relative aspect-square w-full bg-black flex items-center justify-center overflow-hidden cursor-crosshair select-none"
        >
          {errorMsg ? (
            <div className="p-6 text-center text-slate-300 max-w-sm">
              <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
              <p className="text-sm font-medium">{errorMsg}</p>
            </div>
          ) : isInitializing ? (
            <div className="flex flex-col items-center gap-2 text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin text-brand-400" />
              <span className="text-xs">Initializing camera sensor, AF &amp; flash...</span>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                onPlaying={() => {
                  if (stream) void engageHardwareControls(stream);
                }}
                className="w-full h-full object-cover"
              />

              {/* Top Hardware Status HUD (Always-On Flash + Continuous AF) */}
              <div className="pointer-events-none absolute top-3 inset-x-3 flex items-center justify-between text-[11px] font-medium">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md backdrop-blur-md border ${
                    hwStatus.torchActive
                      ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                      : 'bg-black/60 border-white/15 text-slate-300'
                  }`}
                >
                  <Zap className={`w-3.5 h-3.5 ${hwStatus.torchActive ? 'text-amber-300 fill-amber-300' : 'text-slate-400'}`} />
                  <span>{hwStatus.torchActive ? 'Flash Locked On' : 'Flash Auto / Device Managed'}</span>
                </span>

                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-md border border-white/15 text-brand-200">
                  <Focus className="w-3.5 h-3.5 text-brand-300" />
                  <span>
                    {hwStatus.focusMode === 'continuous'
                      ? 'AF Continuous'
                      : hwStatus.focusMode === 'single-shot'
                      ? 'AF Single-Shot'
                      : 'Auto-Focus'}
                  </span>
                </span>
              </div>

              {/* Aiming Reticle / Stem Centering Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-64 h-64 border-2 border-brand-400/90 rounded-full border-dashed flex items-center justify-center">
                  <div className="w-20 h-20 border border-brand-300/80 rounded-full" />
                </div>
                {/* Horizontal & vertical crosshairs */}
                <div className="absolute w-12 h-px bg-brand-400/70" />
                <div className="absolute h-12 w-px bg-brand-400/70" />
              </div>

              {/* Tap-to-Focus Feedback Box */}
              {focusIndicator && (
                <div
                  className="pointer-events-none absolute w-14 h-14 -ml-7 -mt-7 border-2 border-amber-300 rounded-lg animate-ping"
                  style={{ left: `${focusIndicator.x}%`, top: `${focusIndicator.y}%` }}
                />
              )}

              {/* Instructions Banner */}
              <div className="pointer-events-none absolute bottom-3 inset-x-3 bg-black/65 backdrop-blur-md rounded-lg p-2.5 text-center text-xs text-white">
                Always use the provided OptiDark chamber to normalize flash light. Center cut inside guide and tap to refocus.
              </div>
            </>
          )}
        </div>

        {/* Controls */}
        <div className="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
          >
            Cancel
          </button>

          {!errorMsg && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleManualRefocus}
                disabled={isInitializing || !stream}
                title="Trigger autofocus and keep flash on"
                className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg border border-slate-700 transition-colors disabled:opacity-50"
              >
                <Focus className="w-3.5 h-3.5 text-brand-300" />
                <span>Refocus</span>
              </button>
              <button
                type="button"
                onClick={handleSnap}
                disabled={isInitializing}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold rounded-lg shadow-md transition-colors disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                <span>Capture Stem Cut</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
