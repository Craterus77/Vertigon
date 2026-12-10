/**
 * Client-Side Computer Vision Engine for Cotton Stem Cross-Section Analysis
 * Simulates OpenCV pipeline using HTML5 Canvas & TypedArrays for zero-latency in-field evaluation
 */

import { CvCalibrationConfig, CvMasks, StemCvMetrics, StemColorAnalysis } from '../types/stem';
import { PhoneSensorProfile } from '../types/chamber';
import {
  rgbToCielab,
  createHistogramCollection,
  extractVascularColorClusters
} from './cielabColorAnalysis';

export const DEFAULT_CALIBRATION: CvCalibrationConfig = {
  sensitivity: 1.0,
  lumaDarknessCutoff: 55, // CIELAB L* threshold (0-100 scale)
  hueMin: 6, // tan / orange / olive-brown HSV lower bound (scaled 0-180)
  hueMax: 38, // olive / brown HSV upper bound
  minSaturation: 36, // eliminate neutral creamy-white healthy tissue
  xylemInnerRatio: 0.15, // compact cotyledonary pith radius boundary
  xylemOuterRatio: 0.88, // outer cortex / bark boundary
  contrastClip: 2.0,
  edgeRefinement: true
};

// RGB to HSV conversion helper
function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rf) {
      h = ((gf - bf) / delta) % 6;
    } else if (max === gf) {
      h = (bf - rf) / delta + 2;
    } else {
      h = (rf - gf) / delta + 4;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  // Scale H to 0-180 (standard OpenCV convention)
  const hOpenCV = Math.round(h / 2);
  const sOpenCV = max === 0 ? 0 : Math.round((delta / max) * 255);
  const vOpenCV = Math.round(max * 255);

  return [hOpenCV, sOpenCV, vOpenCV];
}

export class CottonCvProcessor {
  /**
   * Run full computer vision pipeline on an HTML Image element or Canvas
   */
  public static async analyzeImage(
    imgElement: HTMLImageElement,
    config: CvCalibrationConfig = DEFAULT_CALIBRATION,
    sensorProfile?: PhoneSensorProfile
  ): Promise<{ metrics: StemCvMetrics; masks: CvMasks; colorAnalysis: StemColorAnalysis }> {
    const startTime = performance.now();

    // 1. Setup processing canvas (standardize dimensions to 512x512 for uniform spatial analysis)
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Failed to get 2D canvas context');

    // Draw scaled image centered on transparent canvas first so alpha & white backgrounds are preserved
    const aspect = imgElement.naturalWidth / Math.max(1, imgElement.naturalHeight);
    let drawW = size;
    let drawH = size;
    let offsetX = 0;
    let offsetY = 0;

    if (aspect > 1) {
      drawH = size / aspect;
      offsetY = (size - drawH) / 2;
    } else {
      drawW = size * aspect;
      offsetX = (size - drawW) / 2;
    }

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(imgElement, offsetX, offsetY, drawW, drawH);

    const frameData = ctx.getImageData(0, 0, size, size);
    const pixels = frameData.data;

    // Determine whether measured optical white-balance gains should be applied
    const calibrationApplied = Boolean(
      sensorProfile?.isActive &&
        sensorProfile.source === 'camera_measured' &&
        sensorProfile.gainMultipliers.length === 3 &&
        sensorProfile.gainMultipliers.every((g) => Number.isFinite(g) && g > 0)
    );
    const [gainR, gainG, gainB] = calibrationApplied
      ? sensorProfile!.gainMultipliers
      : [1.0, 1.0, 1.0];

    // 2. Identify Stem Boundary (Center & Radius) using adaptive foreground detection.
    // Pass the drawn image rectangle so letterbox bars around non-square photos
    // are not mistaken for a transparent cut-out background.
    const imageRect = {
      x: Math.round(offsetX),
      y: Math.round(offsetY),
      w: Math.round(drawW),
      h: Math.round(drawH)
    };
    const { cx, cy, radius, detected, bgMode, lumSpread } = this.findStemCenterAndRadius(
      pixels,
      size,
      size,
      imageRect
    );

    // Apply white-reference chromatic adaptation gains to foreground pixels before segmentation & visualization
    if (calibrationApplied && (gainR !== 1.0 || gainG !== 1.0 || gainB !== 1.0)) {
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3];
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const isBg = a < 128 || (bgMode === 'white' && r > 232 && g > 232 && b > 232);
        if (!isBg) {
          pixels[i] = Math.min(255, Math.max(0, Math.round(r * gainR)));
          pixels[i + 1] = Math.min(255, Math.max(0, Math.round(g * gainG)));
          pixels[i + 2] = Math.min(255, Math.max(0, Math.round(b * gainB)));
        }
      }
    }

    // Build clean display ImageData composited on dark laboratory slate (#0f172a)
    const displayFrame = ctx.createImageData(size, size);
    const dData = displayFrame.data;
    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3];
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const isWhiteBg = bgMode === 'white' && r > 232 && g > 232 && b > 232;
      if (a < 128 || isWhiteBg) {
        dData[i] = 15;
        dData[i + 1] = 23;
        dData[i + 2] = 42;
        dData[i + 3] = 255;
      } else {
        dData[i] = r;
        dData[i + 1] = g;
        dData[i + 2] = b;
        dData[i + 3] = 255;
      }
    }

    if (!detected || radius < 35) {
      ctx.putImageData(displayFrame, 0, 0);
      const scaleIsAssumed = !(config.referenceDiameterMm && config.referenceDiameterMm > 0);
      const fallbackMetrics: StemCvMetrics = {
        stemDetected: false,
        center: { x: size / 2, y: size / 2, radius: 0 },
        totalStemAreaPx: 0,
        xylemAreaPx: 0,
        discoloredXylemAreaPx: 0,
        discoloredPithAreaPx: 0,
        pithAreaPx: 0,
        browningPercentage: 0,
        severityGrade: 0,
        pithInvasionRatio: 0,
        concentricityScore: 0,
        fleckClusterCount: 0,
        presumptiveDiagnosis: 'Undetected: Valid stem cross-section boundary not found.',
        confidence: 0,
        estimatedDiameterMm: 0,
        scaleIsAssumed,
        calibrationApplied,
        occludedAreaMm2: 0,
        executionTimeMs: Math.round(performance.now() - startTime)
      };

      const emptyDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const emptyHisto = createHistogramCollection([]);
      return {
        metrics: fallbackMetrics,
        masks: {
          annotatedDataUrl: emptyDataUrl,
          xylemMaskDataUrl: emptyDataUrl,
          lesionMaskDataUrl: emptyDataUrl,
          heatmapDataUrl: emptyDataUrl
        },
        colorAnalysis: {
          xylemHistograms: emptyHisto,
          fullStemHistograms: emptyHisto,
          necroticHistograms: emptyHisto,
          clusters: [],
          healthyVsNecroticRatio: {
            healthyPercentage: 0,
            necroticPercentage: 0,
            intermediatePercentage: 0
          }
        }
      };
    }

    // 3. Define Concentric Zones
    const pithR = radius * config.xylemInnerRatio;
    const xylemOuterR = radius * config.xylemOuterRatio;
    const pithR2 = pithR * pithR;
    const xylemOuterR2 = xylemOuterR * xylemOuterR;
    const stemR2 = radius * radius;

    // Masks and pixel tracking
    const isXylemZone = new Uint8Array(size * size);
    const isPithZone = new Uint8Array(size * size);
    const isDiscolored = new Uint8Array(size * size);
    const lesionDensityMap = new Float32Array(size * size);

    let totalStemPx = 0;
    let xylemPx = 0;
    let pithPx = 0;
    let discoloredXylemPx = 0;
    let discoloredPithPx = 0;

    // CIELAB pixel storage for histograms & color clustering
    const fullStemLab: [number, number, number][] = [];
    const xylemLab: [number, number, number][] = [];
    const xylemRgb: [number, number, number][] = [];
    const necroticLab: [number, number, number][] = [];

    // Angular distribution histogram (12 sectors around 360 degrees to measure concentricity)
    const sectorFleckCount = new Int32Array(12);

    // 4. Pixel-by-Pixel Multi-Space Color Analysis
    for (let y = 0; y < size; y++) {
      const dy = y - cy;
      const dy2 = dy * dy;

      for (let x = 0; x < size; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy2;
        const idx = (y * size + x) * 4;

        if (d2 <= stemR2) {
          const r = pixels[idx];
          const g = pixels[idx + 1];
          const b = pixels[idx + 2];
          const a = pixels[idx + 3];

          // Skip transparent or bright white cutout border pixels
          if (a < 128 || (bgMode === 'white' && r > 232 && g > 232 && b > 232)) {
            continue;
          }

          totalStemPx++;
          const inPith = d2 <= pithR2;
          const inXylem = !inPith && d2 <= xylemOuterR2;

          const [h, s] = rgbToHsv(r, g, b);
          const labCoord = rgbToCielab(r, g, b);
          const [labL, labA] = labCoord;

          // Discoloration criteria calibrated in CIELAB + HSV:
          // Healthy cotton xylem has higher L* (>55) and neutral-to-negative a* (green-ivory).
          // Vascular browning drops L* while shifting a* positive (red-brown oxidation) or deep necrotic black.
          const effectiveL = config.lumaDarknessCutoff * config.sensitivity;
          const isBrownHue = h >= config.hueMin && h <= config.hueMax && s >= config.minSaturation;
          const isBrownOxidation = labL <= effectiveL && labA >= -0.5 && isBrownHue;
          const isDeepNecrosis = labL <= Math.max(24, effectiveL - 12);
          const discolored = isBrownOxidation || isDeepNecrosis;

          // CIELAB sampling for histograms and color clusters (sample 50% for fast computation)
          if ((x + y) % 2 === 0) {
            fullStemLab.push(labCoord);
            if (inXylem) {
              xylemLab.push(labCoord);
              xylemRgb.push([r, g, b]);
              if (discolored) {
                necroticLab.push(labCoord);
              }
            }
          }

          if (inXylem) {
            isXylemZone[y * size + x] = 1;
            xylemPx++;
            if (discolored) {
              isDiscolored[y * size + x] = 1;
              discoloredXylemPx++;

              // Angular sector tracking
              let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
              if (angleDeg < 0) angleDeg += 360;
              const sector = Math.min(11, Math.floor(angleDeg / 30));
              sectorFleckCount[sector]++;

              // Heatmap density accumulation
              lesionDensityMap[y * size + x] = 1.0;
            }
          } else if (inPith) {
            isPithZone[y * size + x] = 1;
            pithPx++;
            if (discolored) {
              isDiscolored[y * size + x] = 1;
              discoloredPithPx++;
            }
          }
        }
      }
    }

    // 5. Compute Vascular Browning Index & Severity
    const browningPercentage = xylemPx > 0 ? (discoloredXylemPx / xylemPx) * 100 : 0;
    const roundedBrowning = Math.min(100, Math.round(browningPercentage * 10) / 10);
    const severityGrade = this.calculateGrade(roundedBrowning);

    const pithInvasionRatio = pithPx > 0 ? discoloredPithPx / pithPx : 0;

    // Calculate Concentricity Score (Shannon entropy / variance across the 12 sectors)
    let nonZeroSectors = 0;
    for (let i = 0; i < 12; i++) {
      if (sectorFleckCount[i] > 5) nonZeroSectors++;
    }
    const concentricityScore = Math.min(1.0, nonZeroSectors / 10);

    // Differential Diagnosis Heuristic & Signal-Based Heuristic Score (uncalibrated heuristic pending lab PCR validation)
    const contrastFactor = Math.min(1.0, Math.max(0.4, lumSpread / 120));
    const sampleSizeFactor = Math.min(1.0, xylemPx / 18000);
    const computeHeuristicScore = (margin: number) =>
      Math.round(Math.min(0.96, Math.max(0.55, 0.62 + 0.16 * contrastFactor + 0.10 * sampleSizeFactor + 0.08 * margin)) * 100) / 100;

    let diagnosis = 'Healthy (No Vascular Discoloration)';
    let confidence = computeHeuristicScore(0.8);

    if (roundedBrowning < 2.0 && pithInvasionRatio < 0.08) {
      diagnosis = 'Healthy (Clean Vascular Cylinder)';
      const cleanMargin = 1 - Math.max(roundedBrowning / 2.0, pithInvasionRatio / 0.08);
      confidence = computeHeuristicScore(Math.max(0.1, cleanMargin));
    } else if (pithInvasionRatio > 0.42 || (severityGrade >= 4 && pithInvasionRatio > 0.30)) {
      diagnosis = 'Suspected Fusarium Wilt (Pith Core Discoloration Present)';
      const pithMargin = Math.min(1, (pithInvasionRatio - 0.30) / 0.40);
      confidence = computeHeuristicScore(Math.max(0.1, pithMargin));
    } else if (concentricityScore >= 0.4 || roundedBrowning >= 5.0) {
      diagnosis = 'Suspected Verticillium Wilt (Concentric Vascular Ring Occlusion)';
      const ringMargin = Math.min(1, Math.max((concentricityScore - 0.4) / 0.6, (roundedBrowning - 5.0) / 40.0));
      confidence = computeHeuristicScore(Math.max(0.1, ringMargin));
    } else {
      diagnosis = 'Trace Vascular Flecking (Early Verticillium or Physical Stress)';
      confidence = computeHeuristicScore(0.25);
    }

    // Physical measurement conversion (uses user-supplied diameter if provided, otherwise explicitly marked assumed 14.0mm scale)
    const hasMeasuredDiameter = Boolean(config.referenceDiameterMm && config.referenceDiameterMm > 0);
    const targetDiameterMm = hasMeasuredDiameter ? config.referenceDiameterMm! : 14.0;
    const scaleIsAssumed = !hasMeasuredDiameter;
    const mmPerPixel = targetDiameterMm / (radius * 2);
    const occludedMm2 = Math.round(discoloredXylemPx * (mmPerPixel * mmPerPixel) * 10) / 10;

    // 6. Generate Annotated Overlay Canvas
    const annotatedCanvas = document.createElement('canvas');
    annotatedCanvas.width = size;
    annotatedCanvas.height = size;
    const aCtx = annotatedCanvas.getContext('2d')!;
    aCtx.putImageData(displayFrame, 0, 0);

    // Draw Xylem Boundary Rings (Cyan)
    aCtx.lineWidth = 2;
    aCtx.strokeStyle = '#06b6d4'; // Laser cyan
    aCtx.beginPath();
    aCtx.arc(cx, cy, xylemOuterR, 0, Math.PI * 2);
    aCtx.stroke();

    // Pith boundary (Inner cyan dashed)
    aCtx.setLineDash([4, 4]);
    aCtx.strokeStyle = '#38bdf8';
    aCtx.beginPath();
    aCtx.arc(cx, cy, pithR, 0, Math.PI * 2);
    aCtx.stroke();
    aCtx.setLineDash([]);

    // Highlight necrotic lesions in bright red/crimson
    const lesionImgData = aCtx.getImageData(0, 0, size, size);
    const lPixels = lesionImgData.data;
    for (let i = 0; i < size * size; i++) {
      if (isDiscolored[i]) {
        const pIdx = i * 4;
        lPixels[pIdx] = 239; // Red R
        lPixels[pIdx + 1] = 68; // G
        lPixels[pIdx + 2] = 68; // B
        lPixels[pIdx + 3] = 220; // Alpha
      }
    }
    aCtx.putImageData(lesionImgData, 0, 0);

    // Crosshair at stem center
    aCtx.strokeStyle = '#f8fafc';
    aCtx.lineWidth = 1.5;
    aCtx.beginPath();
    aCtx.moveTo(cx - 8, cy);
    aCtx.lineTo(cx + 8, cy);
    aCtx.moveTo(cx, cy - 8);
    aCtx.lineTo(cx, cy + 8);
    aCtx.stroke();

    // 7. Generate Xylem ROI Mask
    const xylemCanvas = document.createElement('canvas');
    xylemCanvas.width = size;
    xylemCanvas.height = size;
    const xCtx = xylemCanvas.getContext('2d')!;
    const xImgData = xCtx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const pIdx = i * 4;
      if (isXylemZone[i]) {
        xImgData.data[pIdx] = 14;
        xImgData.data[pIdx + 1] = 165;
        xImgData.data[pIdx + 2] = 233;
        xImgData.data[pIdx + 3] = 255;
      } else {
        xImgData.data[pIdx] = 15;
        xImgData.data[pIdx + 1] = 23;
        xImgData.data[pIdx + 2] = 42;
        xImgData.data[pIdx + 3] = 255;
      }
    }
    xCtx.putImageData(xImgData, 0, 0);

    // 8. Generate Lesion Mask
    const lesionCanvas = document.createElement('canvas');
    lesionCanvas.width = size;
    lesionCanvas.height = size;
    const lesCtx = lesionCanvas.getContext('2d')!;
    const lesImgData = lesCtx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const pIdx = i * 4;
      if (isDiscolored[i]) {
        lesImgData.data[pIdx] = 239;
        lesImgData.data[pIdx + 1] = 68;
        lesImgData.data[pIdx + 2] = 68;
        lesImgData.data[pIdx + 3] = 255;
      } else {
        lesImgData.data[pIdx] = 15;
        lesImgData.data[pIdx + 1] = 23;
        lesImgData.data[pIdx + 2] = 42;
        lesImgData.data[pIdx + 3] = 255;
      }
    }
    lesCtx.putImageData(lesImgData, 0, 0);

    // 9. Generate Pathology Heatmap (Blur density of vascular blockage)
    const heatCanvas = document.createElement('canvas');
    heatCanvas.width = size;
    heatCanvas.height = size;
    const hCtx = heatCanvas.getContext('2d')!;
    hCtx.fillStyle = '#0f172a';
    hCtx.fillRect(0, 0, size, size);

    // Draw lesion points to scratch canvas first, then apply blur filter ONCE for instant rendering
    const heatPointsCanvas = document.createElement('canvas');
    heatPointsCanvas.width = size;
    heatPointsCanvas.height = size;
    const hpCtx = heatPointsCanvas.getContext('2d')!;
    hpCtx.fillStyle = '#ef4444';
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        if (isDiscolored[y * size + x]) {
          hpCtx.fillRect(x - 2, y - 2, 8, 8);
        }
      }
    }
    hCtx.filter = 'blur(10px)';
    hCtx.drawImage(heatPointsCanvas, 0, 0);
    hCtx.filter = 'none';

    // Outline stem boundary on heatmap
    hCtx.strokeStyle = '#06b6d4';
    hCtx.lineWidth = 1.5;
    hCtx.beginPath();
    hCtx.arc(cx, cy, xylemOuterR, 0, Math.PI * 2);
    hCtx.stroke();

    const metrics: StemCvMetrics = {
      stemDetected: true,
      center: { x: cx, y: cy, radius },
      totalStemAreaPx: totalStemPx,
      xylemAreaPx: xylemPx,
      discoloredXylemAreaPx: discoloredXylemPx,
      discoloredPithAreaPx: discoloredPithPx,
      pithAreaPx: pithPx,
      browningPercentage: roundedBrowning,
      severityGrade,
      pithInvasionRatio: Math.round(pithInvasionRatio * 100) / 100,
      concentricityScore: Math.round(concentricityScore * 100) / 100,
      fleckClusterCount: nonZeroSectors,
      presumptiveDiagnosis: diagnosis,
      confidence,
      estimatedDiameterMm: targetDiameterMm,
      scaleIsAssumed,
      calibrationApplied,
      occludedAreaMm2: occludedMm2,
      executionTimeMs: Math.round(performance.now() - startTime)
    };

    // 10. Compute CIELAB Histograms & Vascular Color Clusters
    const fullStemHistograms = createHistogramCollection(fullStemLab);
    const xylemHistograms = createHistogramCollection(xylemLab);
    const necroticHistograms = createHistogramCollection(
      necroticLab.length > 0 ? necroticLab : [[0, 0, 0]]
    );
    const clusters = extractVascularColorClusters(xylemLab, xylemRgb, 5);

    const healthyPct = Math.round(
      clusters.filter((c) => c.tissueType === 'healthy_xylem').reduce((acc, c) => acc + c.percentage, 0) * 10
    ) / 10;
    const necroticPct = Math.round(
      clusters.filter((c) => c.tissueType === 'severe_necrosis' || c.tissueType === 'extreme_collapse').reduce((acc, c) => acc + c.percentage, 0) * 10
    ) / 10;
    const intermediatePct = Math.max(0, Math.round((100 - healthyPct - necroticPct) * 10) / 10);

    const colorAnalysis: StemColorAnalysis = {
      xylemHistograms,
      fullStemHistograms,
      necroticHistograms,
      clusters,
      healthyVsNecroticRatio: {
        healthyPercentage: healthyPct,
        necroticPercentage: necroticPct,
        intermediatePercentage: intermediatePct
      }
    };

    return {
      metrics,
      masks: {
        annotatedDataUrl: annotatedCanvas.toDataURL('image/jpeg', 0.9),
        xylemMaskDataUrl: xylemCanvas.toDataURL('image/png'),
        lesionMaskDataUrl: lesionCanvas.toDataURL('image/png'),
        heatmapDataUrl: heatCanvas.toDataURL('image/jpeg', 0.9)
      },
      colorAnalysis
    };
  }

  /**
   * Identifies circular/elliptical stem cross-section within the frame.
   * Rejects uniform, blank, or missing-boundary inputs instead of fabricating positive detections.
   */
  private static findStemCenterAndRadius(
    pixels: Uint8ClampedArray,
    width: number,
    height: number,
    imageRect: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: width, h: height }
  ): { cx: number; cy: number; radius: number; detected: boolean; bgMode: 'alpha' | 'white' | 'dark'; lumSpread: number } {
    // Sample the 4 corners of the drawn image (not the canvas) to identify background mode.
    // Canvas corners fall in the transparent letterbox bars for non-square photos.
    const left = Math.min(width - 1, imageRect.x + 4);
    const top = Math.min(height - 1, imageRect.y + 4);
    const right = Math.max(0, imageRect.x + imageRect.w - 5);
    const bottom = Math.max(0, imageRect.y + imageRect.h - 5);
    const corners = [
      [left, top],
      [right, top],
      [left, bottom],
      [right, bottom]
    ];
    let transparentCorners = 0;
    let whiteCorners = 0;
    for (const [x, y] of corners) {
      const idx = (y * width + x) * 4;
      if (pixels[idx + 3] < 128) transparentCorners++;
      else if (pixels[idx] > 232 && pixels[idx + 1] > 232 && pixels[idx + 2] > 232) whiteCorners++;
    }

    const bgMode: 'alpha' | 'white' | 'dark' =
      transparentCorners >= 2 ? 'alpha' : whiteCorners >= 2 ? 'white' : 'dark';

    if (bgMode === 'alpha' || bgMode === 'white') {
      let minX = width;
      let maxX = 0;
      let minY = height;
      let maxY = 0;
      let fgCount = 0;
      let minLum = 255;
      let maxLum = 0;

      for (let y = 0; y < height; y += 2) {
        for (let x = 0; x < width; x += 2) {
          const idx = (y * width + x) * 4;
          const r = pixels[idx];
          const g = pixels[idx + 1];
          const b = pixels[idx + 2];
          const a = pixels[idx + 3];

          const isFg =
            bgMode === 'alpha'
              ? a >= 128
              : a >= 128 && !(r > 232 && g > 232 && b > 232);

          if (isFg) {
            fgCount++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            const lum = (r + g + b) / 3;
            if (lum < minLum) minLum = lum;
            if (lum > maxLum) maxLum = lum;
          }
        }
      }

      const lumSpread = maxLum - minLum;
      const bw = maxX - minX;
      const bh = maxY - minY;
      if (fgCount < 250 || bw < 40 || bh < 40 || lumSpread < 18) {
        return { cx: Math.round(width / 2), cy: Math.round(height / 2), radius: 0, detected: false, bgMode, lumSpread };
      }

      const aspectRatio = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
      const diskAreaApprox = Math.PI * (bw / 2) * (bh / 2);
      const fillRatio = (fgCount * 4) / Math.max(1, diskAreaApprox);
      if (aspectRatio > 2.2 || fillRatio < 0.35) {
        return { cx: Math.round(width / 2), cy: Math.round(height / 2), radius: 0, detected: false, bgMode, lumSpread };
      }

      const cx = Math.round((minX + maxX) / 2);
      const cy = Math.round((minY + maxY) / 2);
      const radius = Math.round((bw + bh) / 4);
      if (radius < 35) {
        return { cx, cy, radius: 0, detected: false, bgMode, lumSpread };
      }
      return { cx, cy, radius: Math.min(Math.round(width * 0.48), radius), detected: true, bgMode, lumSpread };
    }

    // Dark chamber mode: locate luminous stem disc surrounded by darker enclosure boundary
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    let minLum = 255;
    let maxLum = 0;

    const scanMinX = Math.max(15, imageRect.x + 10);
    const scanMaxX = Math.min(width - 15, imageRect.x + imageRect.w - 10);
    const scanMinY = Math.max(15, imageRect.y + 10);
    const scanMaxY = Math.min(height - 15, imageRect.y + imageRect.h - 10);

    for (let y = scanMinY; y < scanMaxY; y += 3) {
      for (let x = scanMinX; x < scanMaxX; x += 3) {
        const idx = (y * width + x) * 4;
        if (pixels[idx + 3] < 128) continue;
        const lum = (pixels[idx] + pixels[idx + 1] + pixels[idx + 2]) / 3;
        if (lum < minLum) minLum = lum;
        if (lum > maxLum) maxLum = lum;
        if (lum > 70) {
          sumX += x;
          sumY += y;
          count++;
        }
      }
    }

    const lumSpread = maxLum - minLum;
    // Reject completely dark, empty, or uniform flat frames
    if (count < 200 || lumSpread < 22) {
      return { cx: Math.round(width / 2), cy: Math.round(height / 2), radius: 0, detected: false, bgMode, lumSpread };
    }

    const cx = Math.round(sumX / count);
    const cy = Math.round(sumY / count);

    const radialDistances: number[] = [];
    for (let a = 0; a < 16; a++) {
      const angle = (a * 2 * Math.PI) / 16;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      let edgeR = 0;
      for (let r = 10; r < Math.min(width, height) / 2; r += 2) {
        const px = Math.round(cx + r * cosA);
        const py = Math.round(cy + r * sinA);
        if (px < 0 || px >= width || py < 0 || py >= height) break;

        const idx = (py * width + px) * 4;
        const lum = (pixels[idx] + pixels[idx + 1] + pixels[idx + 2]) / 3;
        if (lum < 55) {
          edgeR = r;
          break;
        }
      }
      if (edgeR > 20) radialDistances.push(edgeR);
    }

    // Require at least 6 radial boundary hits so flat/unbounded pale canvases are rejected
    if (radialDistances.length < 6) {
      return { cx, cy, radius: 0, detected: false, bgMode, lumSpread };
    }

    const avgRadius = Math.round(radialDistances.reduce((a, b) => a + b, 0) / radialDistances.length);
    if (avgRadius < 35) {
      return { cx, cy, radius: 0, detected: false, bgMode, lumSpread };
    }

    return {
      cx,
      cy,
      radius: Math.min(Math.round(width * 0.46), avgRadius),
      detected: true,
      bgMode,
      lumSpread
    };
  }

  /**
   * CRDC / USDA Standard Vascular Browning Index (VBI) scale
   */
  public static calculateGrade(browningPct: number): number {
    if (browningPct <= 0.5) return 0; // Clean / Healthy
    if (browningPct <= 10.0) return 1; // Trace (<10%)
    if (browningPct <= 25.0) return 2; // Mild (11-25%)
    if (browningPct <= 50.0) return 3; // Moderate (26-50%)
    if (browningPct <= 75.0) return 4; // Severe (51-75%)
    return 5; // Extreme (>75% / collapse)
  }

  public static getGradeLabel(grade: number): { label: string; tone: string; description: string } {
    switch (grade) {
      case 0:
        return {
          label: 'Grade 0: Clean / Healthy',
          tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
          description: 'No vascular browning observed. Intact, creamy-white xylem and clear pith.'
        };
      case 1:
        return {
          label: 'Grade 1: Trace Flecking (<10%)',
          tone: 'text-lime-700 bg-lime-50 border-lime-200',
          description: 'Isolated olive/tan vascular flecks in outer xylem ring. Minimal functional impairment.'
        };
      case 2:
        return {
          label: 'Grade 2: Mild Browning (11–25%)',
          tone: 'text-amber-700 bg-amber-50 border-amber-200',
          description: 'Scattered tan/brown flecking across multiple vascular sectors.'
        };
      case 3:
        return {
          label: 'Grade 3: Moderate Ring (26–50%)',
          tone: 'text-orange-700 bg-orange-50 border-orange-200',
          description: 'Concentric arcs of vascular necrosis in xylem ring. Transpiration capacity restricted.'
        };
      case 4:
        return {
          label: 'Grade 4: Severe Occlusion (51–75%)',
          tone: 'text-rose-700 bg-rose-50 border-rose-200',
          description: 'Extensive continuous dark ring of vascular occlusion. High risk of late-season wilt.'
        };
      case 5:
        return {
          label: 'Grade 5: Extreme Collapse (>75%)',
          tone: 'text-red-900 bg-red-100 border-red-300',
          description: 'Complete vascular collapse or core pith invasion. Severe yield reduction.'
        };
      default:
        return {
          label: 'Unrated',
          tone: 'text-slate-700 bg-slate-100 border-slate-200',
          description: 'Awaiting analysis.'
        };
    }
  }
}
