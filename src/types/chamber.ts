/**
 * OptiDark Chamber & Phone Flash Sensor Calibration Types
 */

export type CalibrationSource = 'uncalibrated' | 'camera_measured' | 'simulated_preview';

export interface PhoneSensorProfile {
  id: string;
  deviceName: string;
  whitePointRgb: [number, number, number];
  gainMultipliers: [number, number, number]; // [gainR, gainG, gainB]
  colorTempKelvin: number;
  luxUniformityScore: number; // 0 - 100% measured across calibration ROI
  chamberType: 'standard_35mm' | 'macro_dual_baffle' | 'clip_universal';
  calibratedAt: string;
  source: CalibrationSource;
  isActive: boolean;
}

export const DEFAULT_SENSOR_PROFILE: PhoneSensorProfile = {
  id: 'default-uncalibrated',
  deviceName: 'Uncalibrated Sensor (1.0x Unity Pass-Through)',
  whitePointRgb: [255, 255, 255],
  gainMultipliers: [1.0, 1.0, 1.0],
  colorTempKelvin: 5500,
  luxUniformityScore: 0,
  chamberType: 'standard_35mm',
  calibratedAt: '',
  source: 'uncalibrated',
  isActive: false
};
