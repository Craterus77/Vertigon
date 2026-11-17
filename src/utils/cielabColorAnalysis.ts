/**
 * CIELAB Color Space Analysis & Vascular Tissue Clustering for Cotton Stems
 * Separates illumination (L*) from chromatic chemical signatures (a*, b*)
 * to robustly detect Verticillium and vascular necrosis.
 */

import {
  ChannelHistogramData,
  CielabHistogramCollection,
  ColorCluster,
  StemColorAnalysis
} from '../types/stem';

// Standard CIE D65 Illuminant Reference White
const REF_X = 0.95047;
const REF_Y = 1.00000;
const REF_Z = 1.08883;

// Baseline Healthy Cotton Xylem Reference in CIELAB space
// Hydrated creamy-ivory to pale green-white xylem tone under standardized illumination
export const HEALTHY_XYLEM_BASELINE_LAB: [number, number, number] = [72.0, -2.5, 22.0];

/**
 * Converts sRGB [0-255] to standard CIELAB [L*: 0..100, a*: -128..127, b*: -128..127]
 */
export function rgbToCielab(r: number, g: number, b: number): [number, number, number] {
  // 1. Convert to linear sRGB
  const toLinear = (c: number) => {
    const v = c / 255;
    return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92;
  };

  const rLin = toLinear(r);
  const gLin = toLinear(g);
  const bLin = toLinear(b);

  // 2. Convert to CIE XYZ (D65 illuminant, 2-degree observer)
  const x = rLin * 0.4124564 + gLin * 0.3575761 + bLin * 0.1804375;
  const y = rLin * 0.2126729 + gLin * 0.7151522 + bLin * 0.0721750;
  const z = rLin * 0.0193339 + gLin * 0.1191920 + bLin * 0.9503041;

  // 3. Normalize to reference white
  const xr = x / REF_X;
  const yr = y / REF_Y;
  const zr = z / REF_Z;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

  const fx = f(xr);
  const fy = f(yr);
  const fz = f(zr);

  const L = Math.max(0, Math.min(100, 116 * fy - 16));
  const a = 500 * (fx - fy);
  const bStar = 200 * (fy - fz);

  return [
    Math.round(L * 100) / 100,
    Math.round(a * 100) / 100,
    Math.round(bStar * 100) / 100
  ];
}

/**
 * Converts CIELAB back to sRGB [0-255] and hex code
 */
export function cielabToRgb(L: number, a: number, b: number): { rgb: [number, number, number]; hex: string } {
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;

  const fInv = (t: number) => (t > 0.2068965 ? t * t * t : (t - 16 / 116) / 7.787);

  const x = REF_X * fInv(fx);
  const y = REF_Y * fInv(fy);
  const z = REF_Z * fInv(fz);

  // XYZ to linear RGB
  const rLin = x * 3.2404542 - y * 1.5371385 - z * 0.4985314;
  const gLin = -x * 0.9692660 + y * 1.8760108 + z * 0.0415560;
  const bLin = x * 0.0556434 - y * 0.2040259 + z * 1.0572252;

  // Gamma companding to sRGB
  const toSrgb = (v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    const companded = clamped > 0.0031308 ? 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055 : 12.92 * clamped;
    return Math.round(companded * 255);
  };

  const r = toSrgb(rLin);
  const g = toSrgb(gLin);
  const bVal = toSrgb(bLin);

  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  const hex = `#${toHex(r)}${toHex(g)}${toHex(bVal)}`;

  return { rgb: [r, g, bVal], hex };
}

/**
 * Calculates CIE76 Color Difference Delta E (Euclidean distance in CIELAB)
 */
export function calculateDeltaE(lab1: [number, number, number], lab2: [number, number, number]): number {
  const dL = lab1[0] - lab2[0];
  const da = lab1[1] - lab2[1];
  const db = lab1[2] - lab2[2];
  return Math.round(Math.sqrt(dL * dL + da * da + db * db) * 10) / 10;
}

/**
 * Builds a frequency histogram and computes statistical moments for a channel
 */
export function buildChannelHistogram(
  values: number[],
  channel: 'L*' | 'a*' | 'b*',
  min: number,
  max: number,
  binCount = 32
): ChannelHistogramData {
  if (values.length === 0) {
    return {
      channel,
      min,
      max,
      binCount,
      bins: new Array(binCount).fill(0),
      binEdges: Array.from({ length: binCount }, (_, i) => min + (i * (max - min)) / binCount),
      mean: 0,
      median: 0,
      stdDev: 0
    };
  }

  const span = max - min;
  const binWidth = span / binCount;
  const bins = new Array(binCount).fill(0);
  const binEdges = Array.from({ length: binCount }, (_, i) => Math.round((min + i * binWidth) * 10) / 10);

  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    sum += v;
    const binIdx = Math.min(binCount - 1, Math.max(0, Math.floor((v - min) / binWidth)));
    bins[binIdx]++;
  }

  const mean = sum / values.length;

  // Median
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];

  // Standard Deviation
  let varianceSum = 0;
  for (let i = 0; i < values.length; i++) {
    const diff = values[i] - mean;
    varianceSum += diff * diff;
  }
  const stdDev = Math.sqrt(varianceSum / values.length);

  return {
    channel,
    min,
    max,
    binCount,
    bins,
    binEdges,
    mean: Math.round(mean * 100) / 100,
    median: Math.round(median * 100) / 100,
    stdDev: Math.round(stdDev * 100) / 100
  };
}

/**
 * Creates full histogram collection (L*, a*, b*) from CIELAB tuples
 */
export function createHistogramCollection(labPixels: [number, number, number][]): CielabHistogramCollection {
  const lValues: number[] = new Array(labPixels.length);
  const aValues: number[] = new Array(labPixels.length);
  const bValues: number[] = new Array(labPixels.length);

  for (let i = 0; i < labPixels.length; i++) {
    lValues[i] = labPixels[i][0];
    aValues[i] = labPixels[i][1];
    bValues[i] = labPixels[i][2];
  }

  return {
    lChannel: buildChannelHistogram(lValues, 'L*', 0, 100, 32),
    aChannel: buildChannelHistogram(aValues, 'a*', -30, 40, 32),
    bChannel: buildChannelHistogram(bValues, 'b*', -15, 65, 32),
    totalPixels: labPixels.length
  };
}

/**
 * Performs k-means clustering in CIELAB space on vascular ring pixels
 */
export function extractVascularColorClusters(
  xylemPixelsLab: [number, number, number][],
  xylemPixelsRgb: [number, number, number][],
  k = 5
): ColorCluster[] {
  if (xylemPixelsLab.length === 0) return [];

  // Downsample if dataset is large for fast interactive response
  const maxSamples = 2000;
  const step = Math.max(1, Math.floor(xylemPixelsLab.length / maxSamples));
  const sampledLab: [number, number, number][] = [];
  const sampledRgb: [number, number, number][] = [];

  for (let i = 0; i < xylemPixelsLab.length; i += step) {
    sampledLab.push(xylemPixelsLab[i]);
    sampledRgb.push(xylemPixelsRgb[i]);
  }

  // Initial centroid seeds spread across real cotton stem L*a*b* spectrum
  const initialCentroids: [number, number, number][] = [
    [72, -3.0, 24], // Healthy hydrated creamy-green xylem
    [63, -0.8, 23], // Light outer xylem / transition zone
    [52, 2.0, 24],  // Olive-tan Verticillium vascular flecks
    [40, 5.0, 21],  // Deep amber-brown necrotic occlusion
    [28, 3.0, 14]   // Severe dark fungal collapse / FOV core
  ];

  const actualK = Math.min(k, sampledLab.length);
  let centroids = initialCentroids.slice(0, actualK);

  // 10 K-Means Iterations
  const assignments = new Int32Array(sampledLab.length);
  const clusterCounts = new Int32Array(actualK);

  for (let iter = 0; iter < 10; iter++) {
    // 1. Assign each pixel to nearest centroid (weighted distance in Lab)
    clusterCounts.fill(0);
    for (let i = 0; i < sampledLab.length; i++) {
      const p = sampledLab[i];
      let minDist = Infinity;
      let bestCluster = 0;

      for (let c = 0; c < actualK; c++) {
        const cent = centroids[c];
        const dL = p[0] - cent[0];
        const da = p[1] - cent[1];
        const db = p[2] - cent[2];
        const dist = dL * dL + da * da + db * db;
        if (dist < minDist) {
          minDist = dist;
          bestCluster = c;
        }
      }
      assignments[i] = bestCluster;
      clusterCounts[bestCluster]++;
    }

    // 2. Recompute centroids
    const sumL = new Float64Array(actualK);
    const sumA = new Float64Array(actualK);
    const sumB = new Float64Array(actualK);

    for (let i = 0; i < sampledLab.length; i++) {
      const c = assignments[i];
      sumL[c] += sampledLab[i][0];
      sumA[c] += sampledLab[i][1];
      sumB[c] += sampledLab[i][2];
    }

    for (let c = 0; c < actualK; c++) {
      if (clusterCounts[c] > 0) {
        centroids[c] = [
          Math.round((sumL[c] / clusterCounts[c]) * 10) / 10,
          Math.round((sumA[c] / clusterCounts[c]) * 10) / 10,
          Math.round((sumB[c] / clusterCounts[c]) * 10) / 10
        ];
      }
    }
  }

  // Build cluster results
  const totalSampled = sampledLab.length;
  const clusters: ColorCluster[] = [];

  for (let c = 0; c < actualK; c++) {
    const count = clusterCounts[c];
    if (count === 0) continue;

    const percentage = Math.round((count / totalSampled) * 1000) / 10;
    const lab = centroids[c];
    const { rgb, hex } = cielabToRgb(lab[0], lab[1], lab[2]);
    const deltaE = calculateDeltaE(lab, HEALTHY_XYLEM_BASELINE_LAB);

    // Pathological Tissue Classification logic
    let tissueType: ColorCluster['tissueType'] = 'healthy_xylem';
    let tissueLabel = 'Healthy Xylem Cylinder';
    let interpretation = 'Intact creamy-white conducting xylem vessels; optimal water transport.';

    const [L, a] = lab;

    if (a < -4.5 && L >= 48) {
      tissueType = 'cambium_periderm';
      tissueLabel = 'Living Cambial Zone';
      interpretation = 'Chlorophyll-containing cambium ring and pericyclic parenchyma.';
    } else if ((L >= 58 && a <= -0.5) || (L >= 68 && a <= 1.2)) {
      tissueType = 'healthy_xylem';
      tissueLabel = 'Clean Healthy Xylem';
      interpretation = 'Normal hydrated wood cylinder with zero fungal melanin accumulation.';
    } else if (L >= 46 && a > -0.5) {
      tissueType = 'mild_flecking';
      tissueLabel = 'Olive-Tan Vascular Flecks';
      interpretation = 'Early tyloses formation and oxidized polyphenols characteristic of Verticillium.';
    } else if (L >= 32 && L < 46) {
      tissueType = 'severe_necrosis';
      tissueLabel = 'Severe Necrotic Occlusion';
      interpretation = 'Extensive vascular gumming, vessel plugging, and brown phenolic deposits.';
    } else if (L < 32) {
      tissueType = 'extreme_collapse';
      tissueLabel = 'Vascular Collapse / Fungal Staining';
      interpretation = 'Dark necrotic collapse typical of deep Fusarium or advanced wilt decay.';
    } else {
      tissueType = 'mild_flecking';
      tissueLabel = 'Transitional Vascular Flecks';
      interpretation = 'Partial vessel discoloration with mild enzymatic oxidation.';
    }

    clusters.push({
      id: c,
      hex,
      rgb,
      lab,
      pixelCount: count,
      percentage,
      tissueType,
      tissueLabel,
      deltaEFromHealthy: deltaE,
      interpretation
    });
  }

  // Sort clusters by Lightness descending (Healthy first -> Necrotic last)
  clusters.sort((a, b) => b.lab[0] - a.lab[0]);

  return clusters;
}
