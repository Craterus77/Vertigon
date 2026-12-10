/**
 * 3D Printed OptiDark Chamber & Phone Flash Sensor Calibration Types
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

export interface ChamberSpec {
  name: string;
  focalDistanceMm: number;
  stemColletMinMm: number;
  stemColletMaxMm: number;
  diffuserMaterial: string;
  chamberBodyMaterial: string;
  lightLeakAttenuationDb: number;
  openScadScript: string;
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

export const CHAMBER_SPECIFICATIONS: ChamberSpec = {
  name: 'CottonChamber OptiDark v2.4 (Parametric)',
  focalDistanceMm: 35.0,
  stemColletMinMm: 8.0,
  stemColletMaxMm: 22.0,
  diffuserMaterial: '0.8mm PTFE Sheet or 99% Diffuse White Matte Barium/PETG',
  chamberBodyMaterial: 'Matte Carbon-Black PETG / PLA (100% Infill for Opacity)',
  lightLeakAttenuationDb: 64.0,
  openScadScript: `// CottonChamber OptiDark v2.4 - Parametric 3D Printable STL
// Designed for Field Smartphone Flash Calibration & Cotton Stem Isolation
$fn = 120;

focal_distance = 35.0; // mm from phone lens to stem cut plane
stem_diameter = 14.0;  // cotyledonary node diameter
chamber_radius = 24.0;
wall_thickness = 3.0;

module optical_hood() {
  difference() {
    // Outer light-tight shell
    cylinder(h=focal_distance, r=chamber_radius);
    // Inner diffuse reflection cavity
    translate([0,0,-1]) cylinder(h=focal_distance+2, r=chamber_radius - wall_thickness);
    // Camera lens aperture (centered)
    translate([0,0,focal_distance-2]) cylinder(h=5, r=7.0);
    // Flash diffuser guide channel (offset 16mm)
    translate([16,0,focal_distance-2]) cylinder(h=5, r=4.5);
  }
}

module stem_chuck_collet() {
  difference() {
    cylinder(h=15, r=18);
    cylinder(h=17, r=stem_diameter/2);
    // White reference disc slide slot (25mm x 2mm)
    translate([-13, -1, 4]) cube([26, 2, 8]);
  }
}

// Assemble chamber
optical_hood();
translate([0, 0, -15]) stem_chuck_collet();`
};
