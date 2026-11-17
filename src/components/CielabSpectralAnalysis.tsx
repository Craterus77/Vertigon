import React, { useState } from 'react';
import { StemColorAnalysis, ChannelHistogramData, ColorCluster } from '../types/stem';
import { BarChart3, Palette, Info, HelpCircle, Layers, CheckCircle2 } from 'lucide-react';

interface CielabSpectralAnalysisProps {
  colorAnalysis: StemColorAnalysis;
}

export const CielabSpectralAnalysis: React.FC<CielabSpectralAnalysisProps> = ({ colorAnalysis }) => {
  const [selectedRegion, setSelectedRegion] = useState<'xylem' | 'stem' | 'necrotic'>('xylem');
  const [hoveredBin, setHoveredBin] = useState<{
    channel: string;
    range: string;
    count: number;
    pct: number;
  } | null>(null);

  const activeHistogramCollection =
    selectedRegion === 'xylem'
      ? colorAnalysis.xylemHistograms
      : selectedRegion === 'stem'
      ? colorAnalysis.fullStemHistograms
      : colorAnalysis.necroticHistograms;

  const { lChannel, aChannel, bChannel, totalPixels } = activeHistogramCollection;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6">
      {/* 1. Header & Region Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900">
              CIELAB Spectral Decomposition &amp; Color Clusters
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Decoupled illumination (L*) and chromatic pigment axes (a*, b*) to isolate vascular necrosis from sun glare.
          </p>
        </div>

        {/* Region Selector Segmented Control */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSelectedRegion('xylem')}
            className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
              selectedRegion === 'xylem'
                ? 'bg-white text-emerald-800 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Vascular Xylem Ring
          </button>
          <button
            type="button"
            onClick={() => setSelectedRegion('stem')}
            className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
              selectedRegion === 'stem'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Full Stem Cut
          </button>
          <button
            type="button"
            onClick={() => setSelectedRegion('necrotic')}
            className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
              selectedRegion === 'necrotic'
                ? 'bg-white text-rose-800 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Necrotic Tissue Only
          </button>
        </div>
      </div>

      {/* 2. Interactive SVG Histograms for L*, a*, b* */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <HistogramChannelCard
          data={lChannel}
          totalPixels={totalPixels}
          title="L* Lightness (Luminance)"
          subtitle="Tissue brightness: Healthy ivory (70–95) vs Necrotic (20–50)"
          gradientType="lightness"
          onHoverBin={setHoveredBin}
        />

        <HistogramChannelCard
          data={aChannel}
          totalPixels={totalPixels}
          title="a* Green-to-Red Axis"
          subtitle="Living cambium (negative green) vs Oxidized tannin (positive red)"
          gradientType="a-axis"
          onHoverBin={setHoveredBin}
        />

        <HistogramChannelCard
          data={bChannel}
          totalPixels={totalPixels}
          title="b* Blue-to-Yellow Axis"
          subtitle="Verticillium olive/amber flecks (elevated +b* 20–45)"
          gradientType="b-axis"
          onHoverBin={setHoveredBin}
        />
      </div>

      {/* Hovered Bin Details HUD */}
      {hoveredBin && (
        <div className="bg-slate-900 text-white px-3.5 py-2 rounded-lg text-xs flex items-center justify-between">
          <span className="font-semibold text-emerald-400">
            {hoveredBin.channel} Bin Range: {hoveredBin.range}
          </span>
          <span className="font-mono text-slate-300">
            {hoveredBin.count.toLocaleString()} pixels ({hoveredBin.pct.toFixed(1)}% of sampled tissue)
          </span>
        </div>
      )}

      {/* 3. Dominant Color Clusters in Vascular Ring */}
      <div className="space-y-4 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-600" />
              <span>Vascular Ring Dominant Color Clusters (k=5 K-Means)</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Unsupervised clustering identifies distinct histological zones: conducting xylem, early flecks, and necrotic collapse.
            </p>
          </div>
          <div className="text-right text-xs font-mono text-slate-500">
            Baseline: L* 72.0, a* -2.5, b* 22.0
          </div>
        </div>

        {/* Stacked Segmented Proportion Bar */}
        <div className="w-full h-4 rounded-full overflow-hidden flex border border-slate-200 shadow-2xs">
          {colorAnalysis.clusters.map((cluster) => (
            <div
              key={cluster.id}
              className="h-full transition-all duration-300"
              style={{
                width: `${cluster.percentage}%`,
                backgroundColor: cluster.hex
              }}
              title={`${cluster.tissueLabel}: ${cluster.percentage}%`}
            />
          ))}
        </div>

        {/* Cluster Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {colorAnalysis.clusters.map((cluster) => {
            const isHealthy = cluster.tissueType === 'healthy_xylem';
            const isMild = cluster.tissueType === 'mild_flecking';
            const isSevere = cluster.tissueType === 'severe_necrosis' || cluster.tissueType === 'extreme_collapse';

            let badgeTone = 'bg-slate-100 text-slate-700 border-slate-200';
            if (isHealthy) badgeTone = 'bg-emerald-50 text-emerald-800 border-emerald-200';
            else if (isMild) badgeTone = 'bg-amber-50 text-amber-800 border-amber-200';
            else if (isSevere) badgeTone = 'bg-rose-50 text-rose-800 border-rose-200';

            return (
              <div
                key={cluster.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition-colors space-y-2.5 text-xs"
              >
                {/* Swatch & Title */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-7 h-7 rounded-lg border border-slate-300 shadow-2xs shrink-0"
                      style={{ backgroundColor: cluster.hex }}
                    />
                    <div>
                      <span className="font-bold text-slate-900 block leading-tight">{cluster.tissueLabel}</span>
                      <span className="font-mono text-[10px] text-slate-500 uppercase">{cluster.hex}</span>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeTone}`}>
                    {cluster.percentage}%
                  </span>
                </div>

                {/* CIELAB Coordinate Metric Strip */}
                <div className="grid grid-cols-4 gap-1 p-2 rounded-lg bg-white border border-slate-200 text-center font-mono text-[11px]">
                  <div>
                    <span className="text-[9px] text-slate-400 font-sans block">L*</span>
                    <span className="font-bold text-slate-900">{cluster.lab[0]}</span>
                  </div>
                  <div>
                    <span className="text-[9px] text-slate-400 font-sans block">a*</span>
                    <span className="font-bold text-slate-900">
                      {cluster.lab[1] > 0 ? `+${cluster.lab[1]}` : cluster.lab[1]}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] text-slate-400 font-sans block">b*</span>
                    <span className="font-bold text-slate-900">
                      {cluster.lab[2] > 0 ? `+${cluster.lab[2]}` : cluster.lab[2]}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] text-slate-400 font-sans block">ΔE*</span>
                    <span
                      className={`font-bold ${
                        cluster.deltaEFromHealthy > 20
                          ? 'text-rose-600'
                          : cluster.deltaEFromHealthy > 10
                          ? 'text-amber-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {cluster.deltaEFromHealthy}
                    </span>
                  </div>
                </div>

                {/* Pathological Interpretation */}
                <p className="text-[11px] text-slate-600 leading-snug">
                  {cluster.interpretation}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Biological & Optical Rationale Callout */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
        <div className="flex items-center gap-1.5 font-bold text-slate-900">
          <Info className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Why CIELAB Color Space is Essential for Cotton Vascular Diagnostics</span>
        </div>
        <p className="leading-relaxed">
          Standard RGB color channels confound brightness changes (sunlight vs canopy shade) with genuine fungal browning. In <strong>CIELAB</strong>, the lightness channel (<strong>L*</strong>) separates shade artifacts, while chromatic axes (<strong>a*</strong> and <strong>b*</strong>) isolate true plant pathology:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-[11px]">
          <div className="p-2.5 rounded-lg bg-white border border-slate-200">
            <strong className="text-slate-900 block mb-0.5">L* Axis (Lightness):</strong>
            Quantifies vessel occlusion. Healthy cotton xylem yields L* &gt; 75. Necrotic occlusions drop L* to 25–50 due to fungal tylose density.
          </div>
          <div className="p-2.5 rounded-lg bg-white border border-slate-200">
            <strong className="text-slate-900 block mb-0.5">a* Axis (Green ↔ Red):</strong>
            Living cambium registers negative a* (chloroplast green). Fungal infection triggers enzymatic polyphenol oxidase, shifting a* positive (red-brown).
          </div>
          <div className="p-2.5 rounded-lg bg-white border border-slate-200">
            <strong className="text-slate-900 block mb-0.5">b* Axis (Blue ↔ Yellow):</strong>
            Cotton synthesizes terpenoid phytoalexins (gossypol) during <em>V. dahliae</em> attacks, causing characteristic elevated yellow/olive-amber b* (+22 to +45).
          </div>
        </div>
      </div>
    </div>
  );
};

interface HistogramChannelCardProps {
  data: ChannelHistogramData;
  totalPixels: number;
  title: string;
  subtitle: string;
  gradientType: 'lightness' | 'a-axis' | 'b-axis';
  onHoverBin: (info: { channel: string; range: string; count: number; pct: number } | null) => void;
}

const HistogramChannelCard: React.FC<HistogramChannelCardProps> = ({
  data,
  totalPixels,
  title,
  subtitle,
  gradientType,
  onHoverBin
}) => {
  const maxCount = Math.max(1, ...data.bins);
  const chartHeight = 85;
  const chartWidth = 240;
  const barWidth = chartWidth / data.binCount;

  // Determine bar fill color based on channel gradient
  const getBarColor = (index: number) => {
    const t = index / (data.binCount - 1);
    if (gradientType === 'lightness') {
      // 0 to 100: dark slate -> ivory
      const lum = Math.round(25 + t * 215);
      return `rgb(${lum}, ${lum}, ${Math.min(255, lum + 10)})`;
    }
    if (gradientType === 'a-axis') {
      // Green (negative) -> Neutral -> Red (positive)
      if (t < 0.45) return '#10b981'; // Green
      if (t < 0.55) return '#94a3b8'; // Neutral
      return '#f43f5e'; // Red
    }
    // b-axis: Blue (negative) -> Neutral -> Amber/Gold (positive)
    if (t < 0.25) return '#38bdf8'; // Blue
    if (t < 0.4) return '#94a3b8'; // Neutral
    return '#f59e0b'; // Amber/Gold
  };

  // Compute position of mean marker on x-axis
  const meanNorm = Math.max(0, Math.min(1, (data.mean - data.min) / (data.max - data.min)));
  const meanX = meanNorm * chartWidth;

  return (
    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 space-y-3">
      {/* Title & Stats */}
      <div>
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-900">{title}</span>
          <span className="text-[10px] font-mono text-slate-500">
            [{data.min}, {data.max}]
          </span>
        </div>
        <p className="text-[10px] text-slate-500 mt-0.5">{subtitle}</p>
      </div>

      {/* Statistical Moments Bar */}
      <div className="grid grid-cols-3 gap-1 py-1.5 px-2 bg-white rounded-lg border border-slate-200 text-center font-mono text-[11px]">
        <div>
          <span className="text-[9px] text-slate-400 font-sans block">Mean</span>
          <span className="font-bold text-slate-800 tabular-nums">{data.mean}</span>
        </div>
        <div>
          <span className="text-[9px] text-slate-400 font-sans block">Median</span>
          <span className="font-bold text-slate-800 tabular-nums">{data.median}</span>
        </div>
        <div>
          <span className="text-[9px] text-slate-400 font-sans block">Std Dev σ</span>
          <span className="font-bold text-slate-800 tabular-nums">{data.stdDev}</span>
        </div>
      </div>

      {/* SVG Histogram */}
      <div className="relative pt-2">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight + 16}`}
          className="w-full h-24 overflow-visible"
        >
          {/* Baseline axis */}
          <line
            x1="0"
            y1={chartHeight}
            x2={chartWidth}
            y2={chartHeight}
            stroke="#cbd5e1"
            strokeWidth="1"
          />

          {/* Histogram Bars */}
          {data.bins.map((count, i) => {
            const h = (count / maxCount) * (chartHeight - 4);
            const x = i * barWidth;
            const y = chartHeight - h;
            const binStart = data.binEdges[i];
            const binEnd = data.binEdges[i + 1] ?? data.max;
            const pct = totalPixels > 0 ? (count / totalPixels) * 100 : 0;

            return (
              <rect
                key={i}
                x={x}
                y={y}
                width={Math.max(1, barWidth - 1)}
                height={Math.max(0, h)}
                fill={getBarColor(i)}
                rx="1"
                className="cursor-pointer hover:opacity-80 transition-opacity"
                onMouseEnter={() =>
                  onHoverBin({
                    channel: data.channel,
                    range: `${binStart.toFixed(1)} to ${binEnd.toFixed(1)}`,
                    count,
                    pct
                  })
                }
                onMouseLeave={() => onHoverBin(null)}
              />
            );
          })}

          {/* Mean vertical indicator */}
          <line
            x1={meanX}
            y1="0"
            x2={meanX}
            y2={chartHeight}
            stroke="#0f172a"
            strokeWidth="1.5"
            strokeDasharray="2,2"
          />

          {/* Axis Labels */}
          <text x="2" y={chartHeight + 12} fontSize="9" fill="#94a3b8" fontFamily="monospace">
            {data.min}
          </text>
          <text
            x={chartWidth - 2}
            y={chartHeight + 12}
            fontSize="9"
            fill="#94a3b8"
            fontFamily="monospace"
            textAnchor="end"
          >
            {data.max}
          </text>
          <text
            x={meanX}
            y={chartHeight + 12}
            fontSize="9"
            fill="#0f172a"
            fontWeight="bold"
            fontFamily="monospace"
            textAnchor="middle"
          >
            μ {data.mean}
          </text>
        </svg>
      </div>
    </div>
  );
};
