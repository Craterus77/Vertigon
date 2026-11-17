import React, { useRef, useState, useEffect } from 'react';
import { Camera, RefreshCw, X, AlertCircle } from 'lucide-react';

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

  useEffect(() => {
    if (!isOpen) {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        setStream(null);
      }
      return;
    }

    let activeStream: MediaStream | null = null;
    setIsInitializing(true);
    setErrorMsg(null);

    navigator.mediaDevices
      ?.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 1280 }
        },
        audio: false
      })
      .then((mediaStream) => {
        activeStream = mediaStream;
        setStream(mediaStream);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          videoRef.current.play();
        }
        setIsInitializing(false);
      })
      .catch((err) => {
        console.error('Camera access error:', err);
        setErrorMsg('Unable to access camera. Please allow camera permissions or upload a photo.');
        setIsInitializing(false);
      });

    return () => {
      if (activeStream) {
        activeStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSnap = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    // Crop a square region centered on video
    const minDim = Math.min(video.videoWidth || 640, video.videoHeight || 640);
    canvas.width = minDim;
    canvas.height = minDim;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sx = ((video.videoWidth || 640) - minDim) / 2;
    const sy = ((video.videoHeight || 640) - minDim) / 2;

    ctx.drawImage(video, sx, sy, minDim, minDim, 0, 0, minDim, minDim);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    onCapture(dataUrl);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between text-white">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-emerald-400" />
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

        {/* Viewport */}
        <div className="relative aspect-square w-full bg-black flex items-center justify-center overflow-hidden">
          {errorMsg ? (
            <div className="p-6 text-center text-slate-300 max-w-sm">
              <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
              <p className="text-sm font-medium">{errorMsg}</p>
            </div>
          ) : isInitializing ? (
            <div className="flex flex-col items-center gap-2 text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin text-emerald-500" />
              <span className="text-xs">Initializing camera sensor...</span>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />

              {/* Aiming Reticle / Stem Centering Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-64 h-64 border-2 border-emerald-400/80 rounded-full border-dashed flex items-center justify-center">
                  <div className="w-20 h-20 border border-sky-400/80 rounded-full" />
                </div>
                {/* Horizontal & vertical crosshairs */}
                <div className="absolute w-12 h-px bg-emerald-400/60" />
                <div className="absolute h-12 w-px bg-emerald-400/60" />
              </div>

              {/* Instructions Banner */}
              <div className="absolute bottom-3 inset-x-3 bg-black/60 backdrop-blur-md rounded-lg p-2.5 text-center text-xs text-white">
                Center perpendicular cut inside the circular guide. Ensure uniform light.
              </div>
            </>
          )}
        </div>

        {/* Controls */}
        <div className="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
          >
            Cancel
          </button>
          {!errorMsg && (
            <button
              type="button"
              onClick={handleSnap}
              disabled={isInitializing}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg shadow-md transition-colors disabled:opacity-50"
            >
              <Camera className="w-4 h-4" />
              <span>Capture Stem Cut</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
