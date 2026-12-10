/**
 * Cotton Vascular Wilt & Stem Diagnostics Types
 */

export interface CvCalibrationConfig {
  sensitivity: number; // 0.5 - 2.0 (multiplier for color detection)
  lumaDarknessCutoff: number; // 0 - 100 (CIELAB L* threshold)
  hueMin: number; // 0 - 180 (HSV Hue lower bound for olive/tan/brown)
  hueMax: number; // 0 - 180 (HSV Hue upper bound)
  minSaturation: number; // 0 - 255
  xylemInnerRatio: number; // default ~0.15 of radius (inner edge / pith boundary)
  xylemOuterRatio: number; // default ~0.88 of radius (outer edge / cortex boundary)
  contrastClip: number; // CLAHE emulation clip limit
  edgeRefinement: boolean;
  referenceDiameterMm?: number; // optional physical stem diameter measured by caliper/collet
}

export interface StemCvMetrics {
  stemDetected: boolean;
  center: { x: number; y: number; radius: number };
  totalStemAreaPx: number;
  xylemAreaPx: number;
  discoloredXylemAreaPx: number;
  discoloredPithAreaPx: number;
  pithAreaPx: number;
  browningPercentage: number; // 0.0 - 100.0% (Vascular Browning Index)
  severityGrade: number; // 0 - 5
  pithInvasionRatio: number; // 0.0 - 1.0
  concentricityScore: number; // 0.0 - 1.0 (uniformity along ring)
  fleckClusterCount: number;
  presumptiveDiagnosis: string;
  confidence: number; // 0.0 - 1.0 heuristic signal consistency score
  estimatedDiameterMm: number; // 14.0 assumed default unless referenceDiameterMm supplied
  scaleIsAssumed: boolean;
  calibrationApplied: boolean;
  occludedAreaMm2: number;
  executionTimeMs: number;
}

export interface ChannelHistogramData {
  channel: 'L*' | 'a*' | 'b*';
  min: number;
  max: number;
  binCount: number;
  bins: number[]; // frequency counts per bin
  binEdges: number[]; // min bound for each bin
  mean: number;
  median: number;
  stdDev: number;
}

export interface CielabHistogramCollection {
  lChannel: ChannelHistogramData;
  aChannel: ChannelHistogramData;
  bChannel: ChannelHistogramData;
  totalPixels: number;
}

export interface ColorCluster {
  id: number;
  hex: string;
  rgb: [number, number, number];
  lab: [number, number, number]; // [L*, a*, b*]
  pixelCount: number;
  percentage: number; // % of sampled vascular ring
  tissueType: 'healthy_xylem' | 'mild_flecking' | 'severe_necrosis' | 'cambium_periderm' | 'extreme_collapse';
  tissueLabel: string;
  deltaEFromHealthy: number; // CIE76 Delta E difference from healthy baseline
  interpretation: string;
}

export interface StemColorAnalysis {
  xylemHistograms: CielabHistogramCollection;
  fullStemHistograms: CielabHistogramCollection;
  necroticHistograms: CielabHistogramCollection;
  clusters: ColorCluster[];
  healthyVsNecroticRatio: {
    healthyPercentage: number;
    necroticPercentage: number;
    intermediatePercentage: number;
  };
}

export interface CvMasks {
  annotatedDataUrl: string;
  xylemMaskDataUrl: string;
  lesionMaskDataUrl: string;
  heatmapDataUrl: string;
}

export interface AiPathologyReport {
  isCottonStemCut: boolean;
  severityGrade: number;
  browningPercentage: number;
  primaryDiagnosis: string;
  pathogenScientificName: string;
  confidenceScore: number;
  differentialDiagnosisSummary: string;
  anatomicalObservations: {
    xylemRingStatus: string;
    pithCoreStatus: string;
    cortexBarkStatus: string;
    discolorationColorTone: string;
    patternDistribution: string;
  };
  agronomicRecommendations: {
    immediateAction: string;
    cultivarStrategy: string;
    rotationAdvice: string;
    sanitationHarvestNote: string;
  };
  yieldRiskAssessment: string;
}

export type SampleOrigin = 'field_survey' | 'real_reference' | 'synthetic_demo';

export interface StemSampleRecord {
  id: string;
  filename: string;
  thumbnailUrl: string;
  sourceImageUrl?: string;
  sampleOrigin: SampleOrigin;
  timestamp: string;
  fieldId: string;
  cultivar: string;
  cutHeight: string;
  growthStage: string;
  gpsCoordinates?: {
    latitude: number;
    longitude: number;
  };
  cvMetrics: StemCvMetrics;
  colorAnalysis?: StemColorAnalysis;
  masks?: CvMasks;
  aiReport?: AiPathologyReport;
  notes?: string;
  ownerId?: string;
  uploaderName?: string;
  cloudSynced?: boolean;
  hasFullPhoto?: boolean;
  localDeviceSaved?: boolean;
}

export interface FieldSurveyAggregates {
  totalSamples: number;
  validDetections: number;
  incidenceRatePct: number; // % of samples with Grade >= 1
  meanSeverityGrade: number;
  meanVbiPercentage: number;
  gradeDistribution: Record<number, number>; // 0: count, 1: count, ...
  verticilliumCount: number;
  fusariumCount: number;
  healthyCount: number;
  otherCount: number;
  estimatedYieldLossPct: number;
}
