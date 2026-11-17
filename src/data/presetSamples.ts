/**
 * Preset Cotton Stem Cut Reference Samples
 * Generates realistic macro stem cross-sections with specific pathological signatures
 */

export interface PresetStemSample {
  id: string;
  name: string;
  cultivar: string;
  fieldId: string;
  cutLocation: string;
  growthStage: string;
  targetGrade: number;
  expectedVbi: number;
  expectedDiagnosis: string;
  pathogen: string;
  clinicalNotes: string;
  isRealSample?: boolean;
  imagePath?: string;
  dataUrl?: string;
}

export const PRESET_STEM_METADATA: Omit<PresetStemSample, 'dataUrl'>[] = [
  {
    id: 'real-stem-1-1',
    name: 'Real Cut 1-1: Scattered Verticillium Flecks',
    cultivar: 'Sicot 748B3F',
    fieldId: 'Block 1 · Transect A',
    cutLocation: 'Cotyledonary node (2.5 cm)',
    growthStage: 'Peak Boll Fill',
    targetGrade: 3,
    expectedVbi: 33.6,
    expectedDiagnosis: 'Suspected Verticillium Wilt (Vascular Flecking)',
    pathogen: 'Verticillium dahliae',
    clinicalNotes: 'Real field stem cut showing scattered dark-brown vascular bundle flecks radiating through the xylem cylinder around a greenish pith.',
    isRealSample: true,
    imagePath: '/assets/aistudio/stem1-1_0cca6001.png'
  },
  {
    id: 'real-stem-1-2',
    name: 'Real Cut 1-2: Diffuse Vascular Browning',
    cultivar: 'Sicot 748B3F',
    fieldId: 'Block 1 · Transect B',
    cutLocation: 'Cotyledonary node (2.5 cm)',
    growthStage: 'Peak Boll Fill',
    targetGrade: 4,
    expectedVbi: 54.6,
    expectedDiagnosis: 'Suspected Verticillium Wilt (Severe Diffuse Browning)',
    pathogen: 'Verticillium dahliae',
    clinicalNotes: 'Real field stem cut exhibiting widespread amber-brown discoloration across most vascular sectors.',
    isRealSample: true,
    imagePath: '/assets/aistudio/stem1-2_bfbd44f4.png'
  },
  {
    id: 'real-stem-1-3',
    name: 'Real Cut 1-3: Peripith & Wedge Necrosis',
    cultivar: 'Sicot 748B3F',
    fieldId: 'Block 1 · Transect C',
    cutLocation: 'Cotyledonary node (2.5 cm)',
    growthStage: 'Peak Boll Fill',
    targetGrade: 3,
    expectedVbi: 27.2,
    expectedDiagnosis: 'Suspected Fusarium / Inner-Ring Wilt',
    pathogen: 'Fusarium oxysporum / V. dahliae',
    clinicalNotes: 'Real field stem cut showing dark necrotic staining ringing the inner pith boundary with a dense dark wedge lesion.',
    isRealSample: true,
    imagePath: '/assets/aistudio/stem1-3_094ac9b3.png'
  },
  {
    id: 'real-stem-1-4',
    name: 'Real Cut 1-4: Concentric Ring Browning',
    cultivar: 'Sicot 748B3F',
    fieldId: 'Block 1 · Transect D',
    cutLocation: 'Cotyledonary node (2.5 cm)',
    growthStage: 'Peak Boll Fill',
    targetGrade: 3,
    expectedVbi: 42.1,
    expectedDiagnosis: 'Suspected Verticillium Wilt (Concentric Ring)',
    pathogen: 'Verticillium dahliae',
    clinicalNotes: 'Real field stem cut displaying classic concentric ring vascular flecking distributed across all radial sectors.',
    isRealSample: true,
    imagePath: '/assets/aistudio/stem1-4_c00ad1fc.png'
  },
  {
    id: 'real-stem-1-5',
    name: 'Real Cut 1-5: Healthy Control Stem',
    cultivar: 'Sicot 748B3F',
    fieldId: 'Block 1 · Transect E',
    cutLocation: 'Cotyledonary node (2.5 cm)',
    growthStage: 'Peak Boll Fill',
    targetGrade: 0,
    expectedVbi: 0.0,
    expectedDiagnosis: 'Healthy (Clean Vascular Cylinder)',
    pathogen: 'None (Healthy Tissue)',
    clinicalNotes: 'Real field stem cut with clean creamy-greenish xylem and intact cambium; zero necrotic vascular browning.',
    isRealSample: true,
    imagePath: '/assets/aistudio/stem1-5_8ed20eb0.png'
  },
  {
    id: 'sample-grade-5-fov',
    name: 'Ref F: Fusarium Core Collapse (Grade 5)',
    cultivar: 'Stoneville ST 4990',
    fieldId: 'Reference Differential',
    cutLocation: 'Cotyledonary node (2.0 cm above soil)',
    growthStage: 'Peak Boll Fill (70 DAS)',
    targetGrade: 5,
    expectedVbi: 86.5,
    expectedDiagnosis: 'Suspected Fusarium Wilt (Pith Core Invasion)',
    pathogen: 'Fusarium oxysporum f. sp. vasinfectum (FOV)',
    clinicalNotes: 'Reference differential showing chocolate-brown to black discoloration penetrating directly into central pith.'
  },
  {
    id: 'sample-charcoal-rot',
    name: 'Ref G: Charcoal Rot (Macrophomina)',
    cultivar: 'Phytogen PHY 480',
    fieldId: 'Reference Differential',
    cutLocation: 'Soil line / Crown node',
    growthStage: 'Drought-Stressed Cutout',
    targetGrade: 4,
    expectedVbi: 52.0,
    expectedDiagnosis: 'Suspected Charcoal Rot (Microsclerotia Present)',
    pathogen: 'Macrophomina phaseolina',
    clinicalNotes: 'Reference differential showing ash-grey xylem discoloration with black pepper-like microsclerotia.'
  }
];

/**
 * Generates high-fidelity botanical synthetic canvas stem cross-sections
 */
export function generateSyntheticStemImage(sampleId: string): string {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // 1. Neutral clipboard / field examination backdrop
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, size, size);

  // Subtle grid on clipboard for measurement reference
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = 180;
  const cambiumRadius = 170;
  const pithRadius = 55;

  // Drop shadow of stem cut on inspection card
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Outer Bark (Periderm & Cortex): brown/greyish-tan fibrous layer
  const barkGrad = ctx.createRadialGradient(cx, cy, cambiumRadius - 5, cx, cy, outerRadius + 2);
  barkGrad.addColorStop(0, '#64748b');
  barkGrad.addColorStop(0.5, '#475569');
  barkGrad.addColorStop(1, '#334155');
  ctx.fillStyle = barkGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
  ctx.fill();

  // Vascular Cambium ring (delicate green boundary)
  ctx.fillStyle = '#84cc16';
  ctx.beginPath();
  ctx.arc(cx, cy, cambiumRadius, 0, Math.PI * 2);
  ctx.fill();

  // Xylem Cylinder (Healthy base: creamy ivory / pale warm white)
  const xylemGrad = ctx.createRadialGradient(cx, cy, pithRadius, cx, cy, cambiumRadius);
  xylemGrad.addColorStop(0, '#fefce8'); // Warm ivory
  xylemGrad.addColorStop(0.7, '#fef9c3'); // Creamy white
  xylemGrad.addColorStop(1, '#fef08a'); // Light cambial tone
  ctx.fillStyle = xylemGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, cambiumRadius - 3, 0, Math.PI * 2);
  ctx.fill();

  // Concentric annual/growth vessel striations in xylem
  ctx.strokeStyle = 'rgba(217, 119, 6, 0.08)';
  ctx.lineWidth = 1;
  for (let r = pithRadius + 15; r < cambiumRadius - 6; r += 12) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Radiating xylem rays (medullary rays)
  ctx.strokeStyle = 'rgba(202, 138, 4, 0.07)';
  for (let a = 0; a < 36; a++) {
    const angle = (a * Math.PI) / 18;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * pithRadius, cy + Math.sin(angle) * pithRadius);
    ctx.lineTo(cx + Math.cos(angle) * (cambiumRadius - 4), cy + Math.sin(angle) * (cambiumRadius - 4));
    ctx.stroke();
  }

  // Central Pith Core (Clean: spongy white / pale celery green)
  const pithGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, pithRadius);
  pithGrad.addColorStop(0, '#ffffff');
  pithGrad.addColorStop(0.7, '#f8fafc');
  pithGrad.addColorStop(1, '#f1f5f9');
  ctx.fillStyle = pithGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, pithRadius, 0, Math.PI * 2);
  ctx.fill();

  // Cellular texture in pith
  ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
  for (let i = 0; i < 60; i++) {
    const pr = Math.random() * (pithRadius - 6);
    const pa = Math.random() * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pathological lesion overlay based on sample type
  if (sampleId === 'sample-grade-1') {
    // Trace flecks in xylem
    ctx.fillStyle = '#78350f'; // Dark amber / olive-brown
    drawVascularFlecks(ctx, cx, cy, pithRadius + 30, cambiumRadius - 15, 18, 2.5);
  } else if (sampleId === 'sample-grade-2') {
    // Mild discoloration: scattered brown clusters
    ctx.fillStyle = '#713f12';
    drawVascularFlecks(ctx, cx, cy, pithRadius + 20, cambiumRadius - 12, 55, 3.2);
    drawConcentricArc(ctx, cx, cy, pithRadius + 50, 0.2, 1.4, '#854d0e', 5);
  } else if (sampleId === 'sample-grade-3') {
    // Moderate ring browning: concentric arcs
    drawConcentricArc(ctx, cx, cy, pithRadius + 45, 0.1, 2.8, '#713f12', 12);
    drawConcentricArc(ctx, cx, cy, pithRadius + 65, 3.2, 5.8, '#5b320b', 14);
    drawVascularFlecks(ctx, cx, cy, pithRadius + 15, cambiumRadius - 10, 85, 3.5);
  } else if (sampleId === 'sample-grade-4') {
    // Severe Verticillium: continuous dark ring
    drawConcentricArc(ctx, cx, cy, pithRadius + 35, 0, Math.PI * 2, '#451a03', 24);
    drawConcentricArc(ctx, cx, cy, pithRadius + 60, 0, Math.PI * 2, '#5b2b08', 20);
    drawVascularFlecks(ctx, cx, cy, pithRadius + 10, cambiumRadius - 8, 140, 4.0);
  } else if (sampleId === 'sample-grade-5-fov') {
    // Fusarium: dark chocolate brown/black, deeply crossing into pith
    drawConcentricArc(ctx, cx, cy, pithRadius + 40, 0, Math.PI * 2, '#291404', 36);
    drawVascularFlecks(ctx, cx, cy, pithRadius, cambiumRadius - 5, 220, 5.0);
    // Pith invasion
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.arc(cx - 8, cy + 4, pithRadius * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#441d08';
    ctx.beginPath();
    ctx.arc(cx + 6, cy - 6, pithRadius * 0.55, 0, Math.PI * 2);
    ctx.fill();
  } else if (sampleId === 'sample-charcoal-rot') {
    // Charcoal rot: ash grey + black microsclerotia pepper spots
    drawConcentricArc(ctx, cx, cy, pithRadius + 40, 0, Math.PI * 2, '#52525b', 22);
    ctx.fillStyle = '#3f3f46';
    ctx.beginPath();
    ctx.arc(cx, cy, pithRadius * 0.85, 0, Math.PI * 2);
    ctx.fill();
    // Black pepper spots
    ctx.fillStyle = '#09090b';
    for (let i = 0; i < 280; i++) {
      const pr = Math.random() * (cambiumRadius - 15);
      const pa = Math.random() * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Realistic razor/secateur cut knife sheen & vascular vessel pores
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.ellipse(cx - 40, cy - 30, cambiumRadius * 0.7, cambiumRadius * 0.4, -0.4, 0, Math.PI * 2);
  ctx.fill();

  return canvas.toDataURL('image/jpeg', 0.92);
}

function drawVascularFlecks(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  minR: number,
  maxR: number,
  count: number,
  dotRadius: number
) {
  for (let i = 0; i < count; i++) {
    const r = minR + Math.random() * (maxR - minR);
    const angle = Math.random() * Math.PI * 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;

    ctx.beginPath();
    ctx.arc(px, py, dotRadius * (0.6 + Math.random() * 0.8), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawConcentricArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  color: string,
  lineWidth: number
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startAngle, endAngle);
  ctx.stroke();
  ctx.restore();
}

// Generate pre-cached preset stem samples
let cachedPresets: PresetStemSample[] | null = null;

export function getPresetStemSamples(): PresetStemSample[] {
  if (cachedPresets) return cachedPresets;

  cachedPresets = PRESET_STEM_METADATA.map((meta) => {
    return {
      ...meta,
      dataUrl: meta.imagePath ? meta.imagePath : generateSyntheticStemImage(meta.id)
    };
  });

  return cachedPresets;
}
