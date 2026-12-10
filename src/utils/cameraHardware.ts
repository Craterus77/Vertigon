/**
 * Mobile Camera Hardware Utilities
 * Enables continuous autofocus (AF) and always-on LED flash (torch) via MediaTrackConstraints
 * with safe fallbacks for browsers/devices that do not expose torch or focusMode capabilities.
 */

export interface CameraHardwareStatus {
  torchSupported: boolean;
  torchActive: boolean;
  focusMode: 'continuous' | 'single-shot' | 'auto';
  canRefocus: boolean;
}

interface ExtendedCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  focusMode?: string[];
  pointsOfInterest?: boolean;
}

interface ExtendedConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
  focusMode?: string;
  pointsOfInterest?: Array<{ x: number; y: number }>;
}

const DEFAULT_STATUS: CameraHardwareStatus = {
  torchSupported: false,
  torchActive: false,
  focusMode: 'auto',
  canRefocus: false
};

/**
 * Configures continuous autofocus and always-on LED flash (torch) on the active video track.
 * Applies focus and torch constraints independently so a device rejecting one still honors the other.
 */
export async function enableCameraFlashAndAutofocus(
  stream: MediaStream
): Promise<CameraHardwareStatus> {
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack || videoTrack.readyState !== 'live') {
    return DEFAULT_STATUS;
  }

  const caps: ExtendedCapabilities =
    typeof videoTrack.getCapabilities === 'function'
      ? (videoTrack.getCapabilities() as ExtendedCapabilities)
      : {};

  let focusMode: CameraHardwareStatus['focusMode'] = 'auto';
  const focusModes = Array.isArray(caps.focusMode) ? caps.focusMode : [];
  const canRefocus =
    focusModes.includes('continuous') ||
    focusModes.includes('single-shot') ||
    Boolean(caps.pointsOfInterest);

  // 1. Enable continuous autofocus (fallback to single-shot if continuous unavailable)
  const desiredFocus = focusModes.includes('continuous')
    ? 'continuous'
    : focusModes.includes('single-shot')
    ? 'single-shot'
    : null;

  if (desiredFocus && typeof videoTrack.applyConstraints === 'function') {
    try {
      const focusConstraint: ExtendedConstraintSet = { focusMode: desiredFocus };
      await videoTrack.applyConstraints({
        advanced: [focusConstraint]
      } as MediaTrackConstraints);
      focusMode = desiredFocus;
    } catch (err) {
      console.warn('Could not apply focusMode constraint:', err);
    }
  }

  // 2. Always turn on LED flash (torch) when supported by the camera hardware & browser
  let torchSupported = Boolean(caps.torch);
  let torchActive = false;

  if (typeof videoTrack.applyConstraints === 'function' && (caps.torch === true || caps.torch === undefined)) {
    try {
      const torchConstraint: ExtendedConstraintSet = { torch: true };
      await videoTrack.applyConstraints({
        advanced: [torchConstraint]
      } as MediaTrackConstraints);
      torchSupported = true;
      torchActive = true;
    } catch (err) {
      // Expected on desktop webcams or browsers without Web Torch API (e.g. iOS Safari)
      if (caps.torch) {
        console.warn('Torch supported by capabilities but failed to engage:', err);
      }
      torchActive = false;
    }
  }

  return {
    torchSupported,
    torchActive,
    focusMode,
    canRefocus
  };
}

/**
 * Triggers an autofocus cycle (optionally at a normalized tap coordinate x, y in [0, 1])
 * while ensuring the LED flash stays turned on.
 */
export async function triggerCameraRefocus(
  stream: MediaStream,
  point?: { x: number; y: number }
): Promise<boolean> {
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack || videoTrack.readyState !== 'live' || typeof videoTrack.applyConstraints !== 'function') {
    return false;
  }

  const caps: ExtendedCapabilities =
    typeof videoTrack.getCapabilities === 'function'
      ? (videoTrack.getCapabilities() as ExtendedCapabilities)
      : {};
  const focusModes = Array.isArray(caps.focusMode) ? caps.focusMode : [];

  try {
    const stepConstraint: ExtendedConstraintSet = {};
    if (focusModes.includes('single-shot')) {
      stepConstraint.focusMode = 'single-shot';
    } else if (focusModes.includes('continuous')) {
      stepConstraint.focusMode = 'continuous';
    }
    if (point && caps.pointsOfInterest) {
      stepConstraint.pointsOfInterest = [
        {
          x: Math.max(0, Math.min(1, point.x)),
          y: Math.max(0, Math.min(1, point.y))
        }
      ];
    }

    if (Object.keys(stepConstraint).length > 0) {
      await videoTrack.applyConstraints({
        advanced: [stepConstraint]
      } as MediaTrackConstraints);
    }

    // Return to continuous AF and re-assert torch ON so refocus never drops the LED flash
    if (focusModes.includes('continuous') && stepConstraint.focusMode === 'single-shot') {
      await new Promise((r) => setTimeout(r, 250));
      if (videoTrack.readyState === 'live') {
        const restoreFocus: ExtendedConstraintSet = { focusMode: 'continuous' };
        await videoTrack.applyConstraints({
          advanced: [restoreFocus]
        } as MediaTrackConstraints).catch(() => {});
      }
    }

    if (caps.torch && videoTrack.readyState === 'live') {
      const keepTorch: ExtendedConstraintSet = { torch: true };
      await videoTrack.applyConstraints({
        advanced: [keepTorch]
      } as MediaTrackConstraints).catch(() => {});
    }

    return true;
  } catch (err) {
    console.warn('Refocus attempt failed:', err);
    return false;
  }
}

/**
 * Cleanly switches off the LED torch before stopping media tracks.
 */
export function stopCameraStreamSafely(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    if (track.kind === 'video' && track.readyState === 'live' && typeof track.applyConstraints === 'function') {
      const caps =
        typeof track.getCapabilities === 'function'
          ? (track.getCapabilities() as ExtendedCapabilities)
          : {};
      if (caps.torch) {
        const offConstraint: ExtendedConstraintSet = { torch: false };
        track.applyConstraints({ advanced: [offConstraint] } as MediaTrackConstraints).catch(() => {});
      }
    }
    track.stop();
  });
}
