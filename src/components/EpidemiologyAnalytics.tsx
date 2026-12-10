import React from 'react';
import { StemSampleRecord } from '../types/stem';
import { Activity, TrendingDown, Map, AlertTriangle, ShieldCheck } from 'lucide-react';

interface EpidemiologyAnalyticsProps {
  samples: StemSampleRecord[];
}

export const EpidemiologyAnalytics: React.FC<EpidemiologyAnalyticsProps> = ({ samples }) => {
  // Aggregate grade frequencies
  const gradeCounts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let verticilliumCount = 0;
  let fusariumCount = 0;
  let healthyCount = 0;
  let otherCount = 0;

  samples.forEach((s) => {
    const g = s.cvMetrics.severityGrade;
    if (g in gradeCounts) gradeCounts[g]++;

    const diag = (s.aiReport?.primaryDiagnosis || s.cvMetrics.presumptiveDiagnosis).toLowerCase();
    if (diag.includes('verticillium')) verticilliumCount++;
    else if (diag.includes('fusarium')) fusariumCount++;
    else if (diag.includes('healthy')) healthyCount++;
    else otherCount++;
  });

  const total = samples.length;
  const validSamples = samples.filter((s) => s.cvMetrics.stemDetected);
  const meanGrade =
    validSamples.length > 0
      ? validSamples.reduce((acc, s) => acc + s.cvMetrics.severityGrade, 0) / validSamples.length
      : 0;

  // Prototype heuristic yield estimate (unvalidated empirical formula: 0.85 * meanGrade^1.75)
  const estimatedYieldLoss =
    validSamples.length > 0 ? Math.min(85, Math.round(0.85 * Math.pow(meanGrade, 1.75) * 10) / 10) : 0;

  const gradeColors = [
    '#10b981', // 0: Emerald
    '#84cc16', // 1: Lime
    '#f59e0b', // 2: Amber
    '#f97316', // 3: Orange
    '#f43f5e', // 4: Rose
    '#b91c1c' // 5: Dark Red
  ];

  const prevalentPathogenLabel =
    total === 0
      ? 'No Survey Data'
      : verticilliumCount === 0 && fusariumCount === 0
      ? otherCount > 0
        ? 'Undifferentiated / Trace Stress'
        : 'No Wilt Pathogens Detected'
      : verticilliumCount > fusariumCount
      ? 'Verticillium dahliae'
      : fusariumCount > verticilliumCount
      ? 'Fusarium oxysporum'
      : 'Verticillium & Fusarium (Equal Incidence)';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Field Epidemiology & Economic Impact</h2>
        <p className="text-xs text-slate-500 mt-1">
          Population-level wilt incidence, severity distribution, and heuristic yield risk modeling across surveyed blocks.
        </p>
      </div>

      {/* 1. Impact Key Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Prototype Yield Impact Heuristic
          </span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-3xl font-bold font-mono text-rose-600 tabular-nums">
              {validSamples.length > 0 ? `-${estimatedYieldLoss}%` : '--'}
            </span>
            {validSamples.length > 0 && <TrendingDown className="w-4 h-4 text-rose-500 inline-block" />}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            Unvalidated prototype heuristic (0.85 × meanGrade^1.75); advisory estimate only
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Prevalent Vascular Pathogen
          </span>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {prevalentPathogenLabel}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {total === 0
              ? 'Record field cuts or load reference samples to compute prevalence'
              : `${verticilliumCount} Verticillium · ${fusariumCount} Fusarium · ${healthyCount} Clean`}
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Harvest Logistics Directive
          </span>
          <div className="text-sm font-bold text-amber-700 mt-1 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {total === 0
                ? 'Awaiting Survey Observations'
                : meanGrade >= 2.0
                ? 'Harvest Infected Blocks Last'
                : 'Standard Harvest Sequence'}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            Prevent mechanical spore spread via cotton picker spindles
          </span>
        </div>
      </div>

      {/* 2. Charts Section: Severity Histogram & Etiology Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Severity Histogram (7 cols) */}
        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600" />
              <span>Severity Grade Distribution (CRDC / USDA 0–5 Scale)</span>
            </h3>
            <span className="text-xs font-mono text-slate-500">n = {samples.length}</span>
          </div>

          <div className="space-y-3 pt-2">
            {[0, 1, 2, 3, 4, 5].map((g) => {
              const count = gradeCounts[g];
              const pct = total > 0 ? (count / total) * 100 : 0;
              const labels = [
                'Grade 0: Clean (0%)',
                'Grade 1: Trace (1–10%)',
                'Grade 2: Mild (11–25%)',
                'Grade 3: Moderate (26–50%)',
                'Grade 4: Severe (51–75%)',
                'Grade 5: Extreme (>75%)'
              ];

              return (
                <div key={g} className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-slate-700">{labels[g]}</span>
                    <span className="font-mono text-slate-900">
                      {count} stems ({pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
                    <div
                      className="h-3 rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(pct > 0 ? 3 : 0, pct)}%`,
                        backgroundColor: gradeColors[g]
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Etiology Breakdown & Fiber Quality Risk (5 cols) */}
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Pathological Etiology Breakdown</span>
          </h3>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">
                Verticillium Wilt
              </span>
              <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums block mt-0.5">
                {verticilliumCount}
              </span>
              <span className="text-[10px] text-slate-500">
                {total > 0 ? ((verticilliumCount / total) * 100).toFixed(0) : 0}% of samples
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">
                Fusarium Wilt (FOV)
              </span>
              <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums block mt-0.5">
                {fusariumCount}
              </span>
              <span className="text-[10px] text-slate-500">
                {total > 0 ? ((fusariumCount / total) * 100).toFixed(0) : 0}% of samples
              </span>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-2 text-xs">
            <span className="font-semibold text-slate-900 block">Lint & Fiber Quality Penalties:</span>
            <ul className="space-y-1.5 text-slate-600">
              <li className="flex items-start gap-1.5">
                <span className="text-rose-500 font-bold">•</span>
                <span>
                  <strong>Micronaire:</strong> Occluded stems lead to premature boll cutout, causing low micronaire (immature fiber discount).
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-rose-500 font-bold">•</span>
                <span>
                  <strong>Fiber Length (UHML):</strong> Moisture stress during elongation phase shortens staple length by 1/32 to 2/32 inches.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-rose-500 font-bold">•</span>
                <span>
                  <strong>Inoculum Carryover:</strong> Verticillium microsclerotia remain viable in soil for 10–14 years; requires long-term rotation.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* 3. Spatial Transect Scouting Grid Simulator */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Map className="w-4 h-4 text-emerald-600" />
              <span>Spatial Field Transect Heatmap (Block Distribution)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Simulated 24-station field grid showing severity hotspots across furrow headlands and tailwater drains.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-600">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
              <span>Clean (0)</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
              <span>Mild (1–2)</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 inline-block" />
              <span>Severe (3–5)</span>
            </span>
          </div>
        </div>

        {/* Spatial Grid (actual recorded samples only; remaining stations unassigned) */}
        <div className="grid grid-cols-6 sm:grid-cols-8 gap-2.5 pt-2">
          {Array.from({ length: 24 }).map((_, idx) => {
            const sample = samples[idx];
            if (!sample) {
              return (
                <div
                  key={idx}
                  className="p-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-slate-400 flex flex-col items-center justify-center text-center"
                >
                  <span className="text-[10px] font-mono opacity-60">P-{idx + 1}</span>
                  <span className="text-sm font-bold font-mono">--</span>
                  <span className="text-[9px] opacity-75">Unsampled</span>
                </div>
              );
            }

            const grade = sample.cvMetrics.severityGrade;
            const vbi = sample.cvMetrics.browningPercentage;

            let cellBg = 'bg-emerald-100 text-emerald-900 border-emerald-300';
            if (grade === 1) cellBg = 'bg-lime-100 text-lime-900 border-lime-300';
            if (grade === 2) cellBg = 'bg-amber-100 text-amber-900 border-amber-300';
            if (grade === 3) cellBg = 'bg-orange-100 text-orange-900 border-orange-300';
            if (grade >= 4) cellBg = 'bg-rose-100 text-rose-900 border-rose-300';

            return (
              <div
                key={idx}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-transform hover:scale-105 cursor-pointer ${cellBg}`}
                title={`${sample.filename} (${sample.fieldId})`}
              >
                <span className="text-[10px] font-mono opacity-60">P-{idx + 1}</span>
                <span className="text-sm font-bold font-mono">G{grade}</span>
                <span className="text-[9px] opacity-75 truncate max-w-full">
                  {grade === 0 ? 'Clean' : `VBI ${vbi.toFixed(0)}%`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
