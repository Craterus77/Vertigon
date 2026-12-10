import React from 'react';
import { BookOpen, Scissors, Calendar, Box, ShieldAlert } from 'lucide-react';

export const FieldProtocolGuide: React.FC = () => {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Cotton Vascular Wilt Field Scouting Protocol</h2>
        <p className="text-xs text-slate-500 mt-1">
          Standardized sampling protocol and pathological differential matrix based on CRDC and USDA diagnostic standards.
        </p>
      </div>

      {/* 1. Standard CRDC / USDA Vascular Browning Index (VBI) Rubric */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-brand-600" />
          <span>Vascular Browning Index (VBI) Rating Rubric</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-900 text-sm">Grade 0: Clean</span>
              <span className="font-mono text-emerald-700 font-semibold">0% Browning</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Xylem is clean and creamy white to light-greenish throughout. Intact central pith with zero enzymatic discoloration.
            </p>
            <div className="text-[11px] text-emerald-800 font-semibold">Agronomic Status: Healthy</div>
          </div>

          <div className="p-4 rounded-xl border border-lime-200 bg-lime-50/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-lime-900 text-sm">Grade 1: Trace Flecking</span>
              <span className="font-mono text-lime-700 font-semibold">1 – 10% VBI</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Isolated pale olive-brown to tan flecks in the outer vascular xylem ring. Central pith clear. Plant maintains full transpiration.
            </p>
            <div className="text-[11px] text-lime-800 font-semibold">Agronomic Status: Sub-clinical</div>
          </div>

          <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-900 text-sm">Grade 2: Mild Browning</span>
              <span className="font-mono text-amber-700 font-semibold">11 – 25% VBI</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Scattered tan vascular flecks across multiple xylem sectors. Early foliar symptoms (interveinal chlorosis) may appear.
            </p>
            <div className="text-[11px] text-amber-800 font-semibold">Agronomic Status: Mild Wilt</div>
          </div>

          <div className="p-4 rounded-xl border border-orange-200 bg-orange-50/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-orange-900 text-sm">Grade 3: Moderate Ring</span>
              <span className="font-mono text-orange-700 font-semibold">26 – 50% VBI</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Concentric arcs of vascular necrosis in xylem ring. Water conductivity compromised under hot afternoon conditions.
            </p>
            <div className="text-[11px] text-orange-800 font-semibold">Agronomic Status: Moderate Wilt</div>
          </div>

          <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-rose-900 text-sm">Grade 4: Severe Occlusion</span>
              <span className="font-mono text-rose-700 font-semibold">51 – 75% VBI</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Extensive continuous dark-brown ring of necrotic vascular bundles. Foliar necrosis, upper boll shedding, and early senescence.
            </p>
            <div className="text-[11px] text-rose-800 font-semibold">Agronomic Status: Severe Wilt</div>
          </div>

          <div className="p-4 rounded-xl border border-red-300 bg-red-50/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-red-950 text-sm">Grade 5: Extreme Collapse</span>
              <span className="font-mono text-red-800 font-semibold">&gt; 75% VBI</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Near-total vascular collapse or deep fungal invasion into the pith core. Typical of severe Verticillium defoliating strains or Fusarium (FOV).
            </p>
            <div className="text-[11px] text-red-900 font-semibold">Agronomic Status: Catastrophic</div>
          </div>
        </div>
      </div>

      {/* 2. Pathological Differential Matrix */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-brand-600" />
          <span>Pathological Differential Matrix</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4">Diagnostic Feature</th>
                <th className="py-3 px-4 text-brand-900 bg-brand-50/70">Verticillium Wilt (V. dahliae)</th>
                <th className="py-3 px-4 text-rose-950 bg-rose-50/50">Fusarium Wilt (FOV)</th>
                <th className="py-3 px-4">Charcoal Rot (M. phaseolina)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-700">Cut Staining Pattern</td>
                <td className="py-3 px-4 text-slate-800 bg-brand-50/30">
                  Pale olive-brown to tan flecks or concentric ring bands in xylem.
                </td>
                <td className="py-3 px-4 text-slate-800 bg-rose-50/20">
                  Continuous dark chocolate-brown to black staining; often a solid sector.
                </td>
                <td className="py-3 px-4 text-slate-800">
                  Ash-grey vascular discoloration with black &quot;pepper spot&quot; microsclerotia.
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-700">Pith Involvement</td>
                <td className="py-3 px-4 text-brand-800 font-bold bg-brand-50/30">
                  Rare. Pith remains clear white or light green.
                </td>
                <td className="py-3 px-4 text-rose-800 font-bold bg-rose-50/20">
                  Common. Staining readily penetrates into the central pith core.
                </td>
                <td className="py-3 px-4 text-slate-800">
                  Pith disintegrates, turning hollow, shreddy, and brittle.
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-700">Cut Elevation Behavior</td>
                <td className="py-3 px-4 text-slate-800 bg-brand-50/30">
                  Staining strongest at cotyledonary node; tapers upward into canopy.
                </td>
                <td className="py-3 px-4 text-slate-800 bg-rose-50/20">
                  Staining continuous from taproot up into lower vegetative branches.
                </td>
                <td className="py-3 px-4 text-slate-800">
                  Concentrated at the soil surface and crown node.
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-700">Foliar Signature</td>
                <td className="py-3 px-4 text-slate-800 bg-brand-50/30">
                  Interveinal chlorosis (&quot;tiger stripe&quot; pattern), marginal necrosis.
                </td>
                <td className="py-3 px-4 text-slate-800 bg-rose-50/20">
                  Sudden wilting, rapid leaf collapse, leaf drop, vascular blackening.
                </td>
                <td className="py-3 px-4 text-slate-800">
                  Premature senescence, leaves remain dry and attached to stems.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Field Sampling Protocol Best Practices */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="w-8 h-8 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center font-bold text-sm">
            1
          </div>
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Scissors className="w-4 h-4 text-brand-600" />
            <span>Cut Height & Knife Hygiene</span>
          </h4>
          <p className="text-xs text-slate-600 leading-relaxed">
            Standardize cuts at the <strong>cotyledonary node</strong> (2 to 3 cm above ground level). Use razor-sharp bypass secateurs; avoid crushing cuts that cause false shadow artifacts. Wipe blades with <strong>70% isopropyl alcohol</strong> between sampling transects to prevent transmitting inoculum.
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="w-8 h-8 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center font-bold text-sm">
            2
          </div>
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-brand-600" />
            <span>Optimal Scouting Window</span>
          </h4>
          <p className="text-xs text-slate-600 leading-relaxed">
            Conduct stem transects between <strong>peak boll fill and defoliation</strong>. Inspecting pre-flowering or early squaring often yields false negatives because vascular colonization has not yet progressed to visible xylem enzymatic oxidation.
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="w-8 h-8 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center font-bold text-sm">
            3
          </div>
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Box className="w-4 h-4 text-brand-600" />
            <span>Mandatory OptiDark Chamber</span>
          </h4>
          <p className="text-xs text-slate-600 leading-relaxed">
            Always attach the <strong>provided OptiDark chamber</strong> over your phone&apos;s camera and LED flash before capturing any stem cut. Do not image cuts in open sunlight or shaded ambient light—the chamber eliminates external glare and normalizes flash illumination for accurate xylem segmentation.
          </p>
        </div>
      </div>
    </div>
  );
};
