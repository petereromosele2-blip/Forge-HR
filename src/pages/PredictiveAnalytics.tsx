import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Sliders,
  RotateCcw,
  Box,
  Grid,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { ParsedDataset, WhatIfParams } from '../types/workforce';
import {
  EXCLUDED_FIELDS_DOC,
  TrainedAttritionPipeline,
  applyWhatIfScenario,
  predictSingleHorizon,
} from '../ml/attritionModel';
import { computeWorkforceForecast, formatCAD } from '../utils/analytics';
import { PlotlyChart } from '../components/PlotlyChart';

interface PredictiveAnalyticsProps {
  dataset: ParsedDataset;
  pipeline: TrainedAttritionPipeline;
  theme: 'light' | 'dark';
}

const DEFAULT_WHAT_IF: WhatIfParams = {
  salaryIncreasePct: 0,
  overtimeReductionHours: 0,
  satisfactionBoost: 0,
  workloadReduction: 0,
  managerSupportBoost: 0,
};

export const PredictiveAnalytics: React.FC<PredictiveAnalyticsProps> = ({
  dataset,
  pipeline,
  theme,
}) => {
  const [surfaceMode, setSurfaceMode] = useState<'3d' | '2d'>('3d');
  const [perfExpanded, setPerfExpanded] = useState(false);
  const [whatIf, setWhatIf] = useState<WhatIfParams>(DEFAULT_WHAT_IF);

  const isDark = theme === 'dark';
  const textColor = isDark ? '#D1D5DB' : '#374151';
  const gridColor = isDark ? '#242933' : '#E5E7EB';
  const hoverBg = isDark ? '#1F242D' : '#FFFFFF';

  // Baseline workforce forecasts (30d, 60d, 90d)
  const baseline30 = useMemo(
    () => computeWorkforceForecast(dataset.current, pipeline, 30),
    [dataset.current, pipeline]
  );
  const baseline60 = useMemo(
    () => computeWorkforceForecast(dataset.current, pipeline, 60),
    [dataset.current, pipeline]
  );
  const baseline90 = useMemo(
    () => computeWorkforceForecast(dataset.current, pipeline, 90),
    [dataset.current, pipeline]
  );

  // Departmental forecast breakdown
  const deptForecasts = useMemo(() => {
    const depts = [...new Set(dataset.current.map((r) => r.Department))].sort();
    return depts
      .map((dept) => {
        const sub = dataset.current.filter((r) => r.Department === dept);
        const f30 = computeWorkforceForecast(sub, pipeline, 30);
        const f60 = computeWorkforceForecast(sub, pipeline, 60);
        const f90 = computeWorkforceForecast(sub, pipeline, 90);
        return {
          department: dept,
          headcount: sub.length,
          exp30: f30 ? f30.expectedDepartures : null,
          exp60: f60 ? f60.expectedDepartures : null,
          exp90: f90 ? f90.expectedDepartures : 0,
          ci90Low: f90 ? f90.ciLower : 0,
          ci90High: f90 ? f90.ciUpper : 0,
          rate90Pct: f90 && sub.length > 0 ? (f90.expectedDepartures / sub.length) * 100 : 0,
          cost90CAD: f90 ? f90.expectedCostCAD : 0,
        };
      })
      .sort((a, b) => b.cost90CAD - a.cost90CAD);
  }, [dataset.current, pipeline]);

  // Key factors (top standardized logistic weights from 90-day model)
  const topModelFactors = useMemo(
    () => pipeline.model90.featureImportances.slice(0, 12).reverse(),
    [pipeline.model90.featureImportances]
  );

  // 3D / 2D Attrition Probability Surface computed directly from actual model inference
  const surfaceGrid = useMemo(() => {
    const xOvertime: number[] = [];
    for (let ot = 0; ot <= 30; ot += 1.5) xOvertime.push(Number(ot.toFixed(1)));

    const ySatisfaction: number[] = [];
    for (let sat = 1; sat <= 5; sat += 0.2) ySatisfaction.push(Number(sat.toFixed(2)));

    const zProbPct: number[][] = [];
    for (const sat of ySatisfaction) {
      const row: number[] = [];
      for (const ot of xOvertime) {
        const prob = predictSingleHorizon(
          {
            ...pipeline.representativeProfile,
            Overtime_Hours_Last_30_Days: ot,
            Job_Satisfaction_Score: sat,
          },
          pipeline.model90
        );
        row.push(Number((prob * 100).toFixed(1)));
      }
      zProbPct.push(row);
    }
    return { xOvertime, ySatisfaction, zProbPct };
  }, [pipeline]);

  // What-If Scenario Inference across current workforce
  const simulatedCurrent = useMemo(
    () => dataset.current.map((emp) => applyWhatIfScenario(emp, whatIf)),
    [dataset.current, whatIf]
  );

  const sim30 = useMemo(
    () => computeWorkforceForecast(simulatedCurrent, pipeline, 30),
    [simulatedCurrent, pipeline]
  );
  const sim60 = useMemo(
    () => computeWorkforceForecast(simulatedCurrent, pipeline, 60),
    [simulatedCurrent, pipeline]
  );
  const sim90 = useMemo(
    () => computeWorkforceForecast(simulatedCurrent, pipeline, 90),
    [simulatedCurrent, pipeline]
  );

  const hasWhatIfChanges =
    whatIf.salaryIncreasePct !== 0 ||
    whatIf.overtimeReductionHours !== 0 ||
    whatIf.satisfactionBoost !== 0 ||
    whatIf.workloadReduction !== 0 ||
    whatIf.managerSupportBoost !== 0;

  const deltaDepartures90 =
    baseline90 && sim90 ? sim90.expectedDepartures - baseline90.expectedDepartures : 0;
  const deltaCost90 =
    baseline90 && sim90 ? sim90.expectedCostCAD - baseline90.expectedCostCAD : 0;

  const colorscaleGreenRed: Plotly.ColorScale = [
    [0, '#10B981'],
    [0.35, '#FACC15'],
    [0.68, '#FF6B00'],
    [1, '#DC2626'],
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <p className="text-xs font-medium text-[#FF6B00] dark:text-[#FF8C42]">
          Predictive Workforce Modeling · L2-Regularized Logistic Regression · Snapshot {dataset.referenceDate}
        </p>
        <h2 className="mt-1 font-display font-bold text-2xl sm:text-3xl tracking-tight text-[#171717] dark:text-white text-balance">
          Attrition Forecast &amp; Financial Risk Exposure
        </h2>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400 max-w-3xl">
          Expected departures equal the sum of calibrated individual exit probabilities across {dataset.current.length} active employees; uncertainty reflects 95% Poisson-binomial intervals.
        </p>
      </div>

      {/* 30 / 60 / 90-Day Forecast Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <HorizonForecastCard
          horizon="30-Day Horizon"
          forecast={baseline30}
          totalActive={dataset.current.length}
          unsupportedReason={pipeline.model30.unsupportedReason}
          accent="cyan"
        />
        <HorizonForecastCard
          horizon="60-Day Horizon"
          forecast={baseline60}
          totalActive={dataset.current.length}
          unsupportedReason={pipeline.model60.unsupportedReason}
          accent="amber"
        />
        <HorizonForecastCard
          horizon="90-Day Horizon (Primary)"
          forecast={baseline90}
          totalActive={dataset.current.length}
          unsupportedReason={pipeline.model90.unsupportedReason}
          accent="orange"
        />
      </div>

      {/* Collapsible Model Performance & Methodology Governance */}
      <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setPerfExpanded((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FFF0E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF8C42] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-semibold text-sm text-[#171717] dark:text-white">
                Model Validation Metrics &amp; Feature Governance
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
                Chronological holdout (90d): ROC-AUC {(pipeline.model90.metrics.rocAuc).toFixed(3)} · Accuracy {(pipeline.model90.metrics.accuracy * 100).toFixed(1)}% · F1 {(pipeline.model90.metrics.f1).toFixed(3)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 shrink-0">
            <span>{perfExpanded ? 'Hide Details' : 'Inspect Metrics'}</span>
            {perfExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {perfExpanded && (
          <div className="px-5 pb-5 pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-5">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                    <th className="py-2 pr-4 font-medium">Horizon Model</th>
                    <th className="py-2 pr-4 font-medium">Train / Test Split (Chronological)</th>
                    <th className="py-2 pr-4 font-medium text-right">Accuracy</th>
                    <th className="py-2 pr-4 font-medium text-right">Precision</th>
                    <th className="py-2 pr-4 font-medium text-right">Recall</th>
                    <th className="py-2 pr-4 font-medium text-right">F1 Score</th>
                    <th className="py-2 pr-4 font-medium text-right">ROC-AUC</th>
                    <th className="py-2 font-medium text-right">Brier Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
                  {[pipeline.model30, pipeline.model60, pipeline.model90].map((m) => (
                    <tr key={m.horizonDays}>
                      <td className="py-2.5 pr-4 font-medium text-[#171717] dark:text-white">
                        {m.horizonDays}-Day Attrition
                      </td>
                      {m.supported ? (
                        <>
                          <td className="py-2.5 pr-4 text-neutral-600 dark:text-neutral-400 tabular-nums">
                            {m.metrics.trainSize} train ({m.metrics.positiveTrain} exits) · {m.metrics.testSize} test ({m.metrics.positiveTest} exits)
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-right">
                            {(m.metrics.accuracy * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-right">
                            {(m.metrics.precision * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-right">
                            {(m.metrics.recall * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-right">
                            {m.metrics.f1.toFixed(3)}
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-right font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                            {m.metrics.rocAuc.toFixed(3)}
                          </td>
                          <td className="py-2.5 font-mono-tabular text-right">
                            {m.metrics.brierScore.toFixed(3)}
                          </td>
                        </>
                      ) : (
                        <td colSpan={7} className="py-2.5 text-amber-600 dark:text-amber-400">
                          {m.unsupportedReason}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-neutral-600 dark:text-neutral-400 pt-1">
              <div className="space-y-1.5">
                <div className="font-semibold text-[#171717] dark:text-white">
                  Leakage-Free Preprocessing Pipeline
                </div>
                <p>
                  Train/test split is chronological ({pipeline.model90.metrics.trainDateRange} train vs. {pipeline.model90.metrics.testDateRange} holdout test). Numeric medians, standard deviations, categorical modes, and one-hot encodings are fitted strictly on training data before transforming test or active records.
                </p>
                <p className="text-[11px] text-neutral-500">
                  Note: For rare short-term events (30-day base rate ~9%), a 0.50 binary cutoff is conservative (affecting 30d precision/recall), whereas continuous probability sums and ROC-AUC accurately rank and calibrate expected departures.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-[#171717] dark:text-white">
                  Explicitly Excluded Fields
                </div>
                <ul className="space-y-1">
                  {EXCLUDED_FIELDS_DOC.map((item) => (
                    <li key={item.field}>
                      <span className="font-medium text-neutral-800 dark:text-neutral-200">{item.field}:</span>{' '}
                      {item.reason}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Interactive 3D Attrition Probability Surface + Key Factors */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
            <div>
              <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
                3D Attrition Probability Surface (Overtime × Job Satisfaction)
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Live model inference across a representative Forge profile ({pipeline.representativeProfile.Department} · {pipeline.representativeProfile.Work_Location} · ${pipeline.representativeProfile.Annual_Salary_CAD.toLocaleString('en-CA')} CAD)
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 shrink-0 self-start">
              <button
                type="button"
                onClick={() => setSurfaceMode('3d')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  surfaceMode === '3d'
                    ? 'bg-white dark:bg-[#14171C] text-[#171717] dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                3D Surface
              </button>
              <button
                type="button"
                onClick={() => setSurfaceMode('2d')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  surfaceMode === '2d'
                    ? 'bg-white dark:bg-[#14171C] text-[#171717] dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                2D Contour
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[420px]">
            {surfaceMode === '3d' ? (
              <PlotlyChart
                style={{ height: 430 }}
                data={[
                  {
                    type: 'surface',
                    x: surfaceGrid.xOvertime,
                    y: surfaceGrid.ySatisfaction,
                    z: surfaceGrid.zProbPct,
                    colorscale: colorscaleGreenRed,
                    cmin: 0,
                    cmax: 85,
                    colorbar: {
                      title: { text: '90d Risk %', font: { size: 11, color: textColor } },
                      tickfont: { size: 10, color: textColor },
                      len: 0.75,
                    },
                    hovertemplate:
                      'Monthly Overtime: %{x} hrs<br>Job Satisfaction: %{y}/5<br>90d Attrition Prob: %{z:.1f}%<extra></extra>',
                  },
                ]}
                layout={{
                  margin: { t: 10, r: 10, b: 10, l: 10 },
                  scene: {
                    xaxis: {
                      title: { text: 'Monthly Overtime (hrs)', font: { size: 11, color: textColor } },
                      tickfont: { size: 10, color: textColor },
                      gridcolor: gridColor,
                    },
                    yaxis: {
                      title: { text: 'Job Satisfaction (1–5)', font: { size: 11, color: textColor } },
                      tickfont: { size: 10, color: textColor },
                      gridcolor: gridColor,
                    },
                    zaxis: {
                      title: { text: '90d Attrition Prob (%)', font: { size: 11, color: textColor } },
                      tickfont: { size: 10, color: textColor },
                      gridcolor: gridColor,
                      range: [0, 90],
                    },
                    camera: {
                      eye: { x: 1.55, y: -1.65, z: 0.95 },
                    },
                  },
                  hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
                }}
              />
            ) : (
              <PlotlyChart
                style={{ height: 430 }}
                data={[
                  {
                    type: 'contour',
                    x: surfaceGrid.xOvertime,
                    y: surfaceGrid.ySatisfaction,
                    z: surfaceGrid.zProbPct,
                    colorscale: colorscaleGreenRed,
                    zmin: 0,
                    zmax: 85,
                    contours: {
                      coloring: 'heatmap',
                      showlabels: true,
                      labelfont: { size: 10, color: '#171717' },
                    },
                    colorbar: {
                      title: { text: '90d Risk %', font: { size: 11, color: textColor } },
                      tickfont: { size: 10, color: textColor },
                    },
                    hovertemplate:
                      'Monthly Overtime: %{x} hrs<br>Job Satisfaction: %{y}/5<br>90d Attrition Prob: %{z:.1f}%<extra></extra>',
                  },
                ]}
                layout={{
                  margin: { t: 20, r: 20, b: 50, l: 60 },
                  xaxis: {
                    title: { text: 'Monthly Overtime (hrs)', font: { size: 11, color: textColor } },
                    tickfont: { size: 10, color: textColor },
                  },
                  yaxis: {
                    title: { text: 'Job Satisfaction (1–5)', font: { size: 11, color: textColor } },
                    tickfont: { size: 10, color: textColor },
                  },
                  hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
                }}
              />
            )}
          </div>
        </section>

        {/* Key Factors Associated with Attrition (Model Weights) */}
        <section className="xl:col-span-5 bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
          <div className="mb-3">
            <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
              Key Model Drivers (90-Day Log-Odds Weights)
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Standardized coefficients from the trained classifier (positive = higher risk, negative = retention-associated)
            </p>
          </div>
          <div className="flex-1 min-h-[420px]">
            <PlotlyChart
              style={{ height: 430 }}
              data={[
                {
                  type: 'bar',
                  orientation: 'h',
                  x: topModelFactors.map((f) => Number(f.weight.toFixed(3))),
                  y: topModelFactors.map((f) => f.label),
                  customdata: topModelFactors.map((f) => f.oddsRatio.toFixed(2)),
                  hovertemplate:
                    '%{y}<br>Weight: %{x:.3f}<br>Odds Ratio: %{customdata}×<extra></extra>',
                  marker: {
                    color: topModelFactors.map((f) =>
                      f.weight >= 0 ? '#FF6B00' : '#10B981'
                    ),
                  },
                },
              ]}
              layout={{
                margin: { t: 16, r: 20, b: 48, l: 170 },
                xaxis: {
                  title: { text: 'Standardized Log-Odds Weight', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                  zeroline: true,
                  zerolinecolor: isDark ? '#4B5563' : '#9CA3AF',
                },
                yaxis: {
                  tickfont: { size: 10.5, color: textColor },
                  automargin: true,
                },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          </div>
        </section>
      </div>

      {/* What-If Retention Scenario Analysis */}
      <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#FFF0E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF8C42] flex items-center justify-center shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
                Workforce What-If Retention Simulator
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Adjust workplace conditions across all {dataset.current.length} active employees · Model-based projections, not guaranteed causal effects
              </p>
            </div>
          </div>

          {hasWhatIfChanges && (
            <button
              type="button"
              onClick={() => setWhatIf(DEFAULT_WHAT_IF)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#FF6B00] hover:bg-[#FFF0E5] dark:hover:bg-[#FF6B00]/15 transition-colors self-start"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Baseline
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Sliders */}
          <div className="lg:col-span-5 space-y-4">
            <SliderControl
              label="Salary Increase"
              valueDisplay={`+${whatIf.salaryIncreasePct}%`}
              value={whatIf.salaryIncreasePct}
              min={0}
              max={20}
              step={1}
              onChange={(v) => setWhatIf((s) => ({ ...s, salaryIncreasePct: v }))}
            />
            <SliderControl
              label="Monthly Overtime Reduction"
              valueDisplay={`-${whatIf.overtimeReductionHours} hrs/mo`}
              value={whatIf.overtimeReductionHours}
              min={0}
              max={20}
              step={1}
              onChange={(v) => setWhatIf((s) => ({ ...s, overtimeReductionHours: v }))}
            />
            <SliderControl
              label="Job Satisfaction Improvement"
              valueDisplay={`+${whatIf.satisfactionBoost.toFixed(1)} pts (cap 5)`}
              value={whatIf.satisfactionBoost}
              min={0}
              max={2}
              step={0.2}
              onChange={(v) => setWhatIf((s) => ({ ...s, satisfactionBoost: v }))}
            />
            <SliderControl
              label="Workload Reduction"
              valueDisplay={`-${whatIf.workloadReduction.toFixed(1)} pts (floor 1)`}
              value={whatIf.workloadReduction}
              min={0}
              max={2}
              step={0.2}
              onChange={(v) => setWhatIf((s) => ({ ...s, workloadReduction: v }))}
            />
            <SliderControl
              label="Management Support Improvement"
              valueDisplay={`+${whatIf.managerSupportBoost.toFixed(1)} pts (cap 5)`}
              value={whatIf.managerSupportBoost}
              min={0}
              max={2}
              step={0.2}
              onChange={(v) => setWhatIf((s) => ({ ...s, managerSupportBoost: v }))}
            />
          </div>

          {/* Baseline vs Simulated Comparison */}
          <div className="lg:col-span-7 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-[#F8F9FC] dark:bg-[#1B1F26] border border-neutral-200 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  90d Expected Exits (Baseline → Sim)
                </div>
                <div className="mt-1.5 font-display font-bold text-xl text-[#171717] dark:text-white tabular-nums">
                  {baseline90?.expectedDepartures.toFixed(1)} → {sim90?.expectedDepartures.toFixed(1)}
                </div>
                <div
                  className={`mt-1 text-xs font-medium tabular-nums ${
                    deltaDepartures90 < -0.05
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  {deltaDepartures90 <= 0 ? '' : '+'}
                  {deltaDepartures90.toFixed(1)} departures
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F8F9FC] dark:bg-[#1B1F26] border border-neutral-200 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  90d Exposure CAD (Baseline → Sim)
                </div>
                <div className="mt-1.5 font-display font-bold text-xl text-[#171717] dark:text-white tabular-nums">
                  {baseline90 ? formatCAD(baseline90.expectedCostCAD, true) : 'N/A'} →{' '}
                  {sim90 ? formatCAD(sim90.expectedCostCAD, true) : 'N/A'}
                </div>
                <div
                  className={`mt-1 text-xs font-medium tabular-nums ${
                    deltaCost90 < -1000
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  {deltaCost90 < 0
                    ? `${formatCAD(Math.abs(deltaCost90))} lower exposure`
                    : 'No change'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F8F9FC] dark:bg-[#1B1F26] border border-neutral-200 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  Simulated 90d Attrition Rate
                </div>
                <div className="mt-1.5 font-display font-bold text-xl text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                  {sim90
                    ? `${((sim90.expectedDepartures / dataset.current.length) * 100).toFixed(1)}%`
                    : 'N/A'}
                </div>
                <div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                  Baseline:{' '}
                  {baseline90
                    ? `${((baseline90.expectedDepartures / dataset.current.length) * 100).toFixed(1)}%`
                    : 'N/A'}
                </div>
              </div>
            </div>

            <PlotlyChart
              style={{ height: 240 }}
              data={[
                {
                  type: 'bar',
                  name: 'Baseline Forecast',
                  x: ['30 Days', '60 Days', '90 Days'],
                  y: [
                    baseline30 ? Number(baseline30.expectedDepartures.toFixed(1)) : 0,
                    baseline60 ? Number(baseline60.expectedDepartures.toFixed(1)) : 0,
                    baseline90 ? Number(baseline90.expectedDepartures.toFixed(1)) : 0,
                  ],
                  marker: { color: '#FF6B00' },
                },
                {
                  type: 'bar',
                  name: 'Simulated What-If',
                  x: ['30 Days', '60 Days', '90 Days'],
                  y: [
                    sim30 ? Number(sim30.expectedDepartures.toFixed(1)) : 0,
                    sim60 ? Number(sim60.expectedDepartures.toFixed(1)) : 0,
                    sim90 ? Number(sim90.expectedDepartures.toFixed(1)) : 0,
                  ],
                  marker: { color: '#10B981' },
                },
              ]}
              layout={{
                barmode: 'group',
                margin: { t: 24, r: 16, b: 36, l: 48 },
                legend: { orientation: 'h', y: 1.15, font: { size: 11, color: textColor } },
                xaxis: { tickfont: { size: 11, color: textColor } },
                yaxis: {
                  title: { text: 'Expected Departures', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                  rangemode: 'tozero',
                },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          </div>
        </div>
      </section>

      {/* Departmental Forecast Breakdown (Chart + Table) */}
      <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
            Forecasted Departmental Attrition &amp; Replacement Exposure (CAD)
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Summed model probabilities and replacement cost exposure across current active departments
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5">
            <PlotlyChart
              style={{ height: 310 }}
              data={[
                {
                  type: 'bar',
                  orientation: 'h',
                  x: [...deptForecasts].reverse().map((d) => Math.round(d.cost90CAD)),
                  y: [...deptForecasts].reverse().map((d) => d.department),
                  hovertemplate: '%{y}<br>90d Exposure: $%{x:,.0f} CAD<extra></extra>',
                  marker: { color: '#FF6B00' },
                },
              ]}
              layout={{
                margin: { t: 10, r: 24, b: 44, l: 120 },
                xaxis: {
                  title: { text: 'Expected 90d Replacement Cost (CAD)', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                },
                yaxis: { tickfont: { size: 11, color: textColor }, automargin: true },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          </div>

          <div className="lg:col-span-7 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                  <th className="py-2 pr-3 font-medium">Department</th>
                  <th className="py-2 pr-3 font-medium text-right">Active</th>
                  <th className="py-2 pr-3 font-medium text-right">30d Exits</th>
                  <th className="py-2 pr-3 font-medium text-right">60d Exits</th>
                  <th className="py-2 pr-3 font-medium text-right">90d Exits (95% CI)</th>
                  <th className="py-2 pr-3 font-medium text-right">90d Rate</th>
                  <th className="py-2 font-medium text-right">90d Cost Exposure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
                {deptForecasts.map((row) => (
                  <tr key={row.department} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                    <td className="py-2.5 pr-3 font-medium text-[#171717] dark:text-white">
                      {row.department}
                    </td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-right">{row.headcount}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-right">
                      {row.exp30 !== null ? row.exp30.toFixed(1) : 'N/A'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-right">
                      {row.exp60 !== null ? row.exp60.toFixed(1) : 'N/A'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-right font-semibold text-[#171717] dark:text-white">
                      {row.exp90.toFixed(1)}{' '}
                      <span className="text-[11px] font-normal text-neutral-500">
                        ({row.ci90Low.toFixed(1)}–{row.ci90High.toFixed(1)})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-right text-[#FF6B00] dark:text-[#FF8C42]">
                      {row.rate90Pct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 font-mono-tabular text-right font-medium">
                      {formatCAD(row.cost90CAD)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};

const HorizonForecastCard: React.FC<{
  horizon: string;
  forecast: ReturnType<typeof computeWorkforceForecast>;
  totalActive: number;
  unsupportedReason?: string;
  accent: 'cyan' | 'amber' | 'orange';
}> = ({ horizon, forecast, totalActive, unsupportedReason, accent }) => {
  const accentColors = {
    cyan: 'text-cyan-600 dark:text-cyan-400',
    amber: 'text-amber-600 dark:text-amber-400',
    orange: 'text-[#FF6B00] dark:text-[#FF8C42]',
  };

  if (!forecast) {
    return (
      <div className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-2">
        <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{horizon}</div>
        <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400 pt-1">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{unsupportedReason || 'Unsupported by available historical exit follow-up data.'}</span>
        </div>
      </div>
    );
  }

  const pct = totalActive > 0 ? (forecast.expectedDepartures / totalActive) * 100 : 0;

  return (
    <div className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
          {horizon}
        </span>
        <span className={`text-xs font-semibold tabular-nums ${accentColors[accent]}`}>
          {pct.toFixed(1)}% of active
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <div className="font-display font-bold text-3xl text-[#171717] dark:text-white tabular-nums">
            {forecast.expectedDepartures.toFixed(1)}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-0.5">
            Expected exits · 95% CI: {forecast.ciLower.toFixed(1)}–{forecast.ciUpper.toFixed(1)}
          </div>
        </div>
        <div className="text-right">
          <div className="font-display font-bold text-lg text-[#171717] dark:text-white tabular-nums">
            {formatCAD(forecast.expectedCostCAD, true)}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums mt-0.5">
            {formatCAD(forecast.costCiLower, true)}–{formatCAD(forecast.costCiUpper, true)}
          </div>
        </div>
      </div>
    </div>
  );
};

const SliderControl: React.FC<{
  label: string;
  valueDisplay: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}> = ({ label, valueDisplay, value, min, max, step, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-neutral-700 dark:text-neutral-300">{label}</span>
      <span className="font-mono-tabular font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
        {valueDisplay}
      </span>
    </div>
    <input
      type="range"
      className="w-full forge-slider"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </div>
);
