/**
 * 3D Printed OptiDark Chamber & Phone Flash Sensor Calibration Types
 */

export interface PhoneSensorProfile {
  id: string;
  deviceName: string;
  whitePointRgb: [number, number, number];
  gainMultipliers: [number, number, number]; // [gainR, gainG, gainB]
  colorTempKelvin: number;
  luxUniformityScore: number; // 0 - 100%
  chamberType: 'standard_35mm' | 'macro_dual_baffle' | 'clip_universal';
  calibratedAt: string;
  isActive: boolean;
  /** True only when the white point was sampled from a live camera frame (not simulated). */
  isMeasured?: boolean;
}

/**
 * Returns the profile whose gains should be applied to user-captured images,
 * or null when there is no real (camera-measured) calibration to apply.
 * The default profile and simulated calibrations are never applied.
 */
export function getAppliedSensorProfile(profile: PhoneSensorProfile | null | undefined): PhoneSensorProfile | null {
  if (!profile || !profile.isActive || !profile.isMeasured) return null;
  return profile;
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
  id: 'default-profile',
  deviceName: 'Calibrated Smartphone Sensor (OptiDark Chamber)',
  whitePointRgb: [248, 246, 244],
  gainMultipliers: [1.028, 1.036, 1.045],
  colorTempKelvin: 5200,
  luxUniformityScore: 98.4,
  chamberType: 'standard_35mm',
  calibratedAt: new Date().toISOString(),
  isActive: true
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
