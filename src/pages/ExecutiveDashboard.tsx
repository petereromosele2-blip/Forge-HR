import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserMinus,
  Activity,
  Smile,
  Clock,
  TrendingUp,
  DollarSign,
  Sparkles,
  RotateCcw,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { FilterState, ParsedDataset } from '../types/workforce';
import { TrainedAttritionPipeline } from '../ml/attritionModel';
import {
  computeWorkforceForecast,
  filterRecords,
  formatCAD,
  meanOf,
  pearsonCorrelation,
} from '../utils/analytics';
import { KpiCard } from '../components/KpiCard';
import { PlotlyChart } from '../components/PlotlyChart';

interface ExecutiveDashboardProps {
  dataset: ParsedDataset;
  pipeline: TrainedAttritionPipeline;
  theme: 'light' | 'dark';
}

interface ExecutiveInsightResponse {
  headline: string;
  keyFindings: string[];
  executiveNarrative: string;
  recommendations: Array<{
    title: string;
    rationale: string;
    targetGroup: string;
  }>;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  dataset,
  pipeline,
  theme,
}) => {
  const [filters, setFilters] = useState<FilterState>({
    department: 'All',
    jobRole: 'All',
    workLocation: 'All',
    shiftPattern: 'All',
  });

  const [aiInsight, setAiInsight] = useState<ExecutiveInsightResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const isDark = theme === 'dark';
  const textColor = isDark ? '#D1D5DB' : '#374151';
  const gridColor = isDark ? '#242933' : '#E5E7EB';
  const hoverBg = isDark ? '#1F242D' : '#FFFFFF';

  const filteredCurrent = useMemo(
    () => filterRecords(dataset.current, filters),
    [dataset.current, filters]
  );
  const filteredHistorical = useMemo(
    () => filterRecords(dataset.historical, filters),
    [dataset.historical, filters]
  );
  const filteredRecentExits = useMemo(
    () => filterRecords(dataset.recentExits, filters),
    [dataset.recentExits, filters]
  );

  // Eligible historical records (>= 90d before reference date)
  const eligibleHistorical = useMemo(() => {
    const refTime = Date.parse(dataset.referenceDate);
    return filteredHistorical.filter((r) => {
      if (r.Attrition_Within_90_Days === null) return false;
      const snapTime = Date.parse(r.Snapshot_Date);
      if (Number.isNaN(snapTime) || Number.isNaN(refTime)) return false;
      return (refTime - snapTime) / (1000 * 60 * 60 * 24) >= 90;
    });
  }, [filteredHistorical, dataset.referenceDate]);

  const historicalAttritionRate = useMemo(() => {
    if (eligibleHistorical.length === 0) return 0;
    const resigned = eligibleHistorical.filter((r) => r.Attrition_Within_90_Days === 1).length;
    return resigned / eligibleHistorical.length;
  }, [eligibleHistorical]);

  const avgSatisfaction = useMemo(
    () => meanOf(filteredCurrent, (r) => r.Job_Satisfaction_Score),
    [filteredCurrent]
  );

  const avgOvertime = useMemo(
    () => meanOf(filteredCurrent, (r) => r.Overtime_Hours_Last_30_Days),
    [filteredCurrent]
  );

  const forecast90 = useMemo(
    () => computeWorkforceForecast(filteredCurrent, pipeline, 90),
    [filteredCurrent, pipeline]
  );

  // 1. Historical Attrition Trends (Grouped by Snapshot Cohort Quarter/Month)
  const trendChart = useMemo(() => {
    const byDate = new Map<string, { total: number; resigned: number }>();
    for (const r of eligibleHistorical) {
      const cur = byDate.get(r.Snapshot_Date) ?? { total: 0, resigned: 0 };
      cur.total++;
      if (r.Attrition_Within_90_Days === 1) cur.resigned++;
      byDate.set(r.Snapshot_Date, cur);
    }
    const dates = [...byDate.keys()].sort();
    const rates = dates.map((d) => {
      const v = byDate.get(d)!;
      return Number(((v.resigned / v.total) * 100).toFixed(1));
    });
    const counts = dates.map((d) => byDate.get(d)!.total);
    const resignedCounts = dates.map((d) => byDate.get(d)!.resigned);

    return { dates, rates, counts, resignedCounts };
  }, [eligibleHistorical]);

  // 2. Attrition Rate by Department
  const deptAttritionChart = useMemo(() => {
    const map = new Map<string, { total: number; resigned: number }>();
    for (const r of eligibleHistorical) {
      const cur = map.get(r.Department) ?? { total: 0, resigned: 0 };
      cur.total++;
      if (r.Attrition_Within_90_Days === 1) cur.resigned++;
      map.set(r.Department, cur);
    }
    const rows = [...map.entries()]
      .map(([dept, v]) => ({
        dept,
        rate: (v.resigned / v.total) * 100,
        total: v.total,
        resigned: v.resigned,
      }))
      .sort((a, b) => a.rate - b.rate);
    return rows;
  }, [eligibleHistorical]);

  // 3. Job Satisfaction vs Historical Attrition
  const satisfactionChart = useMemo(() => {
    const scores = [1, 2, 3, 4, 5];
    return scores.map((s) => {
      const sub = eligibleHistorical.filter((r) => Math.round(r.Job_Satisfaction_Score) === s);
      const resigned = sub.filter((r) => r.Attrition_Within_90_Days === 1).length;
      return {
        score: `Score ${s}`,
        rate: sub.length > 0 ? (resigned / sub.length) * 100 : 0,
        total: sub.length,
        resigned,
      };
    });
  }, [eligibleHistorical]);

  // 4. Overtime & Workload Analysis
  const overtimeWorkloadChart = useMemo(() => {
    const otBands = [
      { label: '0–9 hrs', min: 0, max: 9 },
      { label: '10–19 hrs', min: 10, max: 19 },
      { label: '20+ hrs', min: 20, max: 999 },
    ];
    const workloads = [1, 2, 3, 4, 5];

    const traces: Plotly.Data[] = otBands.map((band, idx) => {
      const colors = ['#10B981', '#F59E0B', '#FF6B00'];
      const yVals = workloads.map((wl) => {
        const sub = eligibleHistorical.filter(
          (r) =>
            Math.round(r.Workload_Score) === wl &&
            r.Overtime_Hours_Last_30_Days >= band.min &&
            r.Overtime_Hours_Last_30_Days <= band.max
        );
        if (sub.length === 0) return 0;
        const res = sub.filter((r) => r.Attrition_Within_90_Days === 1).length;
        return Number(((res / sub.length) * 100).toFixed(1));
      });
      const counts = workloads.map((wl) => {
        const sub = eligibleHistorical.filter(
          (r) =>
            Math.round(r.Workload_Score) === wl &&
            r.Overtime_Hours_Last_30_Days >= band.min &&
            r.Overtime_Hours_Last_30_Days <= band.max
        );
        return sub.length;
      });
      return {
        type: 'bar',
        name: `Overtime ${band.label}`,
        x: workloads.map((w) => `Workload ${w}`),
        y: yVals,
        customdata: counts,
        hovertemplate: '%{x}<br>%{fullData.name}<br>Attrition: %{y:.1f}% (n=%{customdata})<extra></extra>',
        marker: { color: colors[idx], borderRadius: 4 },
      };
    });
    return traces;
  }, [eligibleHistorical]);

  // 5. Employee Retention Factors (Pearson correlation with historical 90d attrition)
  const retentionFactors = useMemo(() => {
    const vars: Array<{ key: keyof typeof eligibleHistorical[0]; label: string }> = [
      { key: 'Job_Satisfaction_Score', label: 'Job Satisfaction' },
      { key: 'Engagement_Score', label: 'Engagement Score' },
      { key: 'Manager_Support_Score', label: 'Manager Support' },
      { key: 'Training_Hours_Last_90_Days', label: 'Training Hours (90d)' },
      { key: 'Work_Life_Balance_Score', label: 'Work-Life Balance' },
      { key: 'Tenure_Months', label: 'Tenure (Months)' },
      { key: 'Absence_Days_Last_90_Days', label: 'Absence Days (90d)' },
      { key: 'Months_Since_Last_Promotion', label: 'Months Since Promotion' },
      { key: 'Workload_Score', label: 'Workload Score' },
      { key: 'Overtime_Hours_Last_30_Days', label: 'Monthly Overtime' },
    ];
    const y = eligibleHistorical.map((r) => r.Attrition_Within_90_Days ?? 0);
    return vars
      .map((v) => ({
        label: v.label,
        corr: pearsonCorrelation(
          eligibleHistorical.map((r) => Number(r[v.key])),
          y
        ),
      }))
      .sort((a, b) => a.corr - b.corr);
  }, [eligibleHistorical]);

  // 6. Departmental Workforce Distribution (Current active employees stacked by Work Location)
  const deptDistribution = useMemo(() => {
    const depts = [...new Set(filteredCurrent.map((r) => r.Department))].sort();
    const locs = [...new Set(filteredCurrent.map((r) => r.Work_Location))].sort();
    const locColors: Record<string, string> = {
      Calgary: '#FF6B00',
      'Fort McMurray': '#06B6D4',
      'Grande Prairie': '#8B5CF6',
    };
    const fallbackPalette = ['#FF6B00', '#06B6D4', '#8B5CF6', '#10B981', '#F59E0B'];

    const traces: Plotly.Data[] = locs.map((loc, idx) => ({
      type: 'bar',
      name: loc,
      x: depts,
      y: depts.map(
        (d) => filteredCurrent.filter((r) => r.Department === d && r.Work_Location === loc).length
      ),
      marker: { color: locColors[loc] ?? fallbackPalette[idx % fallbackPalette.length] },
      hovertemplate: '%{x} · ' + loc + ': %{y} active<extra></extra>',
    }));
    return { traces, depts };
  }, [filteredCurrent]);

  // 7. Correlation Heatmap
  const correlationMatrix = useMemo(() => {
    const cols: Array<{ label: string; get: (r: typeof eligibleHistorical[0]) => number }> = [
      { label: '90d Attrition', get: (r) => r.Attrition_Within_90_Days ?? 0 },
      { label: 'Overtime (30d)', get: (r) => r.Overtime_Hours_Last_30_Days },
      { label: 'Workload', get: (r) => r.Workload_Score },
      { label: 'Satisfaction', get: (r) => r.Job_Satisfaction_Score },
      { label: 'Engagement', get: (r) => r.Engagement_Score },
      { label: 'Mgr Support', get: (r) => r.Manager_Support_Score },
      { label: 'Work-Life Bal', get: (r) => r.Work_Life_Balance_Score },
      { label: 'Promo Wait (mo)', get: (r) => r.Months_Since_Last_Promotion },
      { label: 'Training (90d)', get: (r) => r.Training_Hours_Last_90_Days },
      { label: 'Salary (CAD)', get: (r) => r.Annual_Salary_CAD },
    ];

    const series = cols.map((c) => eligibleHistorical.map((r) => c.get(r)));
    const z: number[][] = [];
    const text: string[][] = [];

    for (let i = 0; i < cols.length; i++) {
      const rowZ: number[] = [];
      const rowText: string[] = [];
      for (let j = 0; j < cols.length; j++) {
        const val = i === j ? 1 : pearsonCorrelation(series[i], series[j]);
        const rounded = Number(val.toFixed(2));
        rowZ.push(rounded);
        rowText.push(rounded.toFixed(2));
      }
      z.push(rowZ);
      text.push(rowText);
    }

    return { labels: cols.map((c) => c.label), z, text };
  }, [eligibleHistorical]);

  // Build context payload for Gemini Executive Summary
  const analyticsContext = useMemo(
    () => ({
      referenceDate: dataset.referenceDate,
      activeFilters: filters,
      activeEmployeesCount: filteredCurrent.length,
      recentExitsCount: filteredRecentExits.length,
      recentExitsDetails: filteredRecentExits.map((e) => ({
        department: e.Department,
        role: e.Job_Role,
        location: e.Work_Location,
        exitDate: e.Exit_Date,
        satisfaction: e.Job_Satisfaction_Score,
        managerSupport: e.Manager_Support_Score,
        overtime: e.Overtime_Hours_Last_30_Days,
      })),
      eligibleHistoricalCount: eligibleHistorical.length,
      historical90DayAttritionRatePct: Number((historicalAttritionRate * 100).toFixed(1)),
      avgActiveSatisfactionOutOf5: Number(avgSatisfaction.toFixed(2)),
      avgActiveMonthlyOvertimeHrs: Number(avgOvertime.toFixed(1)),
      expectedDeparturesNext90Days: forecast90
        ? Number(forecast90.expectedDepartures.toFixed(1))
        : null,
      expectedDepartures95CI: forecast90
        ? [Number(forecast90.ciLower.toFixed(1)), Number(forecast90.ciUpper.toFixed(1))]
        : null,
      estimatedReplacementExposureCAD: forecast90
        ? Math.round(forecast90.expectedCostCAD)
        : null,
      topHistoricalCorrelationsWithAttrition: retentionFactors.map((f) => ({
        factor: f.label,
        pearsonR: Number(f.corr.toFixed(3)),
      })),
      highestAttritionDepartments: [...deptAttritionChart]
        .reverse()
        .slice(0, 4)
        .map((d) => ({
          department: d.dept,
          historicalAttritionPct: Number(d.rate.toFixed(1)),
          cohortSize: d.total,
        })),
    }),
    [
      dataset.referenceDate,
      filters,
      filteredCurrent.length,
      filteredRecentExits,
      eligibleHistorical.length,
      historicalAttritionRate,
      avgSatisfaction,
      avgOvertime,
      forecast90,
      retentionFactors,
      deptAttritionChart,
    ]
  );

  const fetchExecutiveSummary = async (signal?: AbortSignal) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/insights/executive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analyticsContext }),
        signal,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate AI executive summary.');
      }
      setAiInsight(data as ExecutiveInsightResponse);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setAiError(err instanceof Error ? err.message : 'Unable to load AI executive summary.');
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchExecutiveSummary(controller.signal);
    return () => controller.abort();
    // Only auto-trigger on initial mount or dataset refresh; user can regenerate after filtering
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset.sourceName, dataset.allRecords.length]);

  const hasActiveFilters =
    filters.department !== 'All' ||
    filters.jobRole !== 'All' ||
    filters.workLocation !== 'All' ||
    filters.shiftPattern !== 'All';

  const resetFilters = () =>
    setFilters({
      department: 'All',
      jobRole: 'All',
      workLocation: 'All',
      shiftPattern: 'All',
    });

  return (
    <div className="space-y-6">
      {/* Page Title & Filter Bar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-medium text-[#FF6B00] dark:text-[#FF8C42]">
            Snapshot Reference · {dataset.referenceDate} · Calgary HQ &amp; Alberta Field Operations
          </p>
          <h2 className="mt-1 font-display font-bold text-2xl sm:text-3xl tracking-tight text-[#171717] dark:text-white text-balance">
            Workforce Attrition &amp; Retention Overview
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400 max-w-3xl">
            Descriptive cohort diagnostics separated strictly across {dataset.historical.length} historical observations, {dataset.current.length} active employees, and {dataset.recentExits.length} recent voluntary exits.
          </p>
        </div>

        {/* Filter Controls */}
        <div className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 flex flex-wrap items-center gap-2.5">
          <FilterSelect
            label="Department"
            value={filters.department}
            options={['All', ...pipeline.availableOptions.departments]}
            onChange={(v) => setFilters((f) => ({ ...f, department: v }))}
          />
          <FilterSelect
            label="Job Role"
            value={filters.jobRole}
            options={['All', ...pipeline.availableOptions.jobRoles]}
            onChange={(v) => setFilters((f) => ({ ...f, jobRole: v }))}
          />
          <FilterSelect
            label="Location"
            value={filters.workLocation}
            options={['All', ...pipeline.availableOptions.locations]}
            onChange={(v) => setFilters((f) => ({ ...f, workLocation: v }))}
          />
          <FilterSelect
            label="Shift"
            value={filters.shiftPattern}
            options={['All', ...pipeline.availableOptions.shifts]}
            onChange={(v) => setFilters((f) => ({ ...f, shiftPattern: v }))}
          />
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#FF6B00] hover:bg-[#FFF0E5] dark:hover:bg-[#FF6B00]/15 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* 7 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4">
        <KpiCard
          label="Active Employees"
          value={filteredCurrent.length.toLocaleString('en-CA')}
          subtext={`of ${dataset.current.length} total active`}
          accent="orange"
          icon={<Users className="w-4 h-4" />}
        />
        <KpiCard
          label="Recent Resignations"
          value={String(filteredRecentExits.length)}
          subtext="Voluntary exits (Nov 2026)"
          accent="amber"
          icon={<UserMinus className="w-4 h-4" />}
        />
        <KpiCard
          label="Historical 90d Attrition"
          value={`${(historicalAttritionRate * 100).toFixed(1)}%`}
          subtext={`${eligibleHistorical.filter((r) => r.Attrition_Within_90_Days === 1).length} of ${eligibleHistorical.length} eligible`}
          accent="purple"
          icon={<Activity className="w-4 h-4" />}
        />
        <KpiCard
          label="Avg Satisfaction"
          value={`${avgSatisfaction.toFixed(2)} / 5`}
          subtext="Current active cohort"
          accent="emerald"
          icon={<Smile className="w-4 h-4" />}
        />
        <KpiCard
          label="Avg Monthly Overtime"
          value={`${avgOvertime.toFixed(1)} hrs`}
          subtext="Last 30 days per employee"
          accent="cyan"
          icon={<Clock className="w-4 h-4" />}
        />
        <KpiCard
          label="Expected Exits (90d)"
          value={forecast90 ? forecast90.expectedDepartures.toFixed(1) : 'N/A'}
          subtext={
            forecast90
              ? `95% CI: ${forecast90.ciLower.toFixed(1)}–${forecast90.ciUpper.toFixed(1)}`
              : 'Model unavailable'
          }
          accent="orange"
          icon={<TrendingUp className="w-4 h-4" />}
        />
        <KpiCard
          label="Est. Replacement Cost"
          value={forecast90 ? formatCAD(forecast90.expectedCostCAD, true) : 'N/A'}
          subtext={
            forecast90
              ? `95% CI: ${formatCAD(forecast90.costCiLower, true)}–${formatCAD(forecast90.costCiUpper, true)}`
              : '90-day exposure'
          }
          accent="amber"
          icon={<DollarSign className="w-4 h-4" />}
        />
      </div>

      {/* AI Executive Summary Section */}
      <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#FFF0E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF8C42] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
                Executive AI Briefing &amp; Retention Strategy
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Synthesized from filtered workforce metrics · Distinguishes statistical association from causation
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchExecutiveSummary()}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#FF6B00] text-white hover:bg-[#E56000] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiLoading ? 'Analyzing Workforce...' : hasActiveFilters ? 'Update Brief for Filters' : 'Regenerate Brief'}
          </button>
        </div>

        {aiError && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <div className="font-semibold">AI Briefing Unavailable</div>
              <div className="text-xs mt-0.5 opacity-90">{aiError}</div>
            </div>
          </div>
        )}

        {aiLoading && !aiInsight && (
          <div className="space-y-3 animate-pulse py-2">
            <div className="h-5 bg-neutral-200 dark:bg-neutral-800 rounded w-2/3" />
            <div className="h-4 bg-neutral-100 dark:bg-neutral-800/70 rounded w-full" />
            <div className="h-4 bg-neutral-100 dark:bg-neutral-800/70 rounded w-5/6" />
          </div>
        )}

        {aiInsight && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="font-display font-semibold text-lg text-[#171717] dark:text-white leading-snug">
                {aiInsight.headline}
              </div>
              <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
                {aiInsight.executiveNarrative}
              </p>
              <div className="space-y-2 pt-1">
                <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  Key Quantitative Findings
                </div>
                <ul className="space-y-1.5 text-sm text-neutral-700 dark:text-neutral-300">
                  {aiInsight.keyFindings.map((finding, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#FF6B00] shrink-0" />
                      <span>{finding}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3 lg:border-l lg:border-neutral-200 dark:lg:border-neutral-800 lg:pl-6">
              <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Recommended Supportive Actions
              </div>
              <div className="space-y-3">
                {aiInsight.recommendations.map((rec, idx) => (
                  <div
                    key={idx}
                    className="pb-3 border-b border-neutral-100 dark:border-neutral-800/80 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#171717] dark:text-white">
                        {rec.title}
                      </span>
                      <span className="text-[11px] font-medium text-[#FF6B00] dark:text-[#FF8C42] whitespace-nowrap">
                        {rec.targetGroup}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      {rec.rationale}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Recent Exits Context Strip */}
      {filteredRecentExits.length > 0 && (
        <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display font-semibold text-sm text-[#171717] dark:text-white">
                Recent Voluntary Resignations (Last 30 Days Prior to Snapshot)
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Separated from active headcount and historical training cohorts
              </p>
            </div>
            <span className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
              Total Replacement Cost: {formatCAD(filteredRecentExits.reduce((s, r) => s + r.Estimated_Replacement_Cost_CAD, 0))}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                  <th className="py-2 pr-4 font-medium">Employee ID</th>
                  <th className="py-2 pr-4 font-medium">Department · Role</th>
                  <th className="py-2 pr-4 font-medium">Location</th>
                  <th className="py-2 pr-4 font-medium">Exit Date</th>
                  <th className="py-2 pr-4 font-medium text-right">Satisfaction</th>
                  <th className="py-2 pr-4 font-medium text-right">Mgr Support</th>
                  <th className="py-2 pr-4 font-medium text-right">Overtime (30d)</th>
                  <th className="py-2 font-medium text-right">Est. Replacement Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
                {filteredRecentExits.map((ex) => (
                  <tr key={ex.Employee_ID} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                    <td className="py-2.5 pr-4 font-mono-tabular font-medium text-[#171717] dark:text-white">
                      {ex.Employee_ID}
                    </td>
                    <td className="py-2.5 pr-4 text-neutral-700 dark:text-neutral-300">
                      {ex.Department} · {ex.Job_Role}
                    </td>
                    <td className="py-2.5 pr-4 text-neutral-600 dark:text-neutral-400">
                      {ex.Work_Location}
                    </td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-neutral-600 dark:text-neutral-400">
                      {ex.Exit_Date}
                    </td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-right text-neutral-700 dark:text-neutral-300">
                      {ex.Job_Satisfaction_Score}/5
                    </td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-right text-neutral-700 dark:text-neutral-300">
                      {ex.Manager_Support_Score}/5
                    </td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-right text-neutral-700 dark:text-neutral-300">
                      {ex.Overtime_Hours_Last_30_Days} hrs
                    </td>
                    <td className="py-2.5 font-mono-tabular text-right font-medium text-[#FF6B00] dark:text-[#FF8C42]">
                      {formatCAD(ex.Estimated_Replacement_Cost_CAD)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Charts Grid Row 1: Historical Trends & Attrition by Department */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Historical 90-Day Attrition by Snapshot Cohort"
          subtitle="Tracks 90-day exit percentage among eligible historical observation cohorts (not monthly headcounts)"
        >
          {eligibleHistorical.length === 0 ? (
            <EmptyChartState />
          ) : (
            <PlotlyChart
              style={{ height: 310 }}
              data={[
                {
                  type: 'scatter',
                  mode: 'lines+markers',
                  name: '90-Day Attrition %',
                  x: trendChart.dates,
                  y: trendChart.rates,
                  customdata: trendChart.counts.map((c, i) => [c, trendChart.resignedCounts[i]]),
                  hovertemplate:
                    'Cohort %{x}<br>90d Attrition: %{y:.1f}%<br>Resigned: %{customdata[1]} / %{customdata[0]} obs<extra></extra>',
                  line: { color: '#FF6B00', width: 2.5 },
                  marker: { color: '#FF6B00', size: 6 },
                  fill: 'tozeroy',
                  fillcolor: isDark ? 'rgba(255,107,0,0.12)' : 'rgba(255,107,0,0.08)',
                },
              ]}
              layout={{
                margin: { t: 16, r: 16, b: 48, l: 48 },
                xaxis: {
                  title: { text: 'Snapshot Cohort Date', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                },
                yaxis: {
                  title: { text: '90-Day Attrition (%)', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                  rangemode: 'tozero',
                },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          )}
        </ChartCard>

        <ChartCard
          title="Historical 90-Day Attrition Rate by Department"
          subtitle="Observed 90-day resignation rates across eligible historical department cohorts"
        >
          {deptAttritionChart.length === 0 ? (
            <EmptyChartState />
          ) : (
            <PlotlyChart
              style={{ height: 310 }}
              data={[
                {
                  type: 'bar',
                  orientation: 'h',
                  x: deptAttritionChart.map((d) => Number(d.rate.toFixed(1))),
                  y: deptAttritionChart.map((d) => d.dept),
                  customdata: deptAttritionChart.map((d) => [d.resigned, d.total]),
                  hovertemplate:
                    '%{y}<br>90d Attrition: %{x:.1f}%<br>%{customdata[0]} resigned / %{customdata[1]} obs<extra></extra>',
                  marker: {
                    color: deptAttritionChart.map((d) =>
                      d.rate >= 33 ? '#FF6B00' : d.rate >= 27 ? '#FF8C42' : '#06B6D4'
                    ),
                  },
                },
              ]}
              layout={{
                margin: { t: 16, r: 24, b: 44, l: 120 },
                xaxis: {
                  title: { text: '90-Day Attrition (%)', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                  rangemode: 'tozero',
                },
                yaxis: {
                  tickfont: { size: 11, color: textColor },
                  automargin: true,
                },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          )}
        </ChartCard>
      </div>

      {/* Charts Grid Row 2: Satisfaction vs Attrition & Overtime/Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Job Satisfaction vs. Historical Attrition"
          subtitle="Lower job satisfaction scores show substantially higher historical 90-day departure rates"
        >
          {eligibleHistorical.length === 0 ? (
            <EmptyChartState />
          ) : (
            <PlotlyChart
              style={{ height: 310 }}
              data={[
                {
                  type: 'bar',
                  x: satisfactionChart.map((s) => s.score),
                  y: satisfactionChart.map((s) => Number(s.rate.toFixed(1))),
                  customdata: satisfactionChart.map((s) => [s.resigned, s.total]),
                  hovertemplate:
                    '%{x}<br>90d Attrition: %{y:.1f}%<br>%{customdata[0]} / %{customdata[1]} obs<extra></extra>',
                  marker: {
                    color: ['#FF6B00', '#FF8C42', '#F59E0B', '#06B6D4', '#10B981'],
                  },
                },
              ]}
              layout={{
                margin: { t: 16, r: 16, b: 44, l: 48 },
                xaxis: {
                  tickfont: { size: 11, color: textColor },
                },
                yaxis: {
                  title: { text: '90-Day Attrition (%)', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                  rangemode: 'tozero',
                },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          )}
        </ChartCard>

        <ChartCard
          title="Overtime &amp; Workload Analysis"
          subtitle="90-day attrition percentage across workload levels (1–5) segmented by monthly overtime bands"
        >
          {eligibleHistorical.length === 0 ? (
            <EmptyChartState />
          ) : (
            <PlotlyChart
              style={{ height: 310 }}
              data={overtimeWorkloadChart}
              layout={{
                barmode: 'group',
                margin: { t: 16, r: 16, b: 48, l: 48 },
                legend: {
                  orientation: 'h',
                  y: 1.12,
                  font: { size: 11, color: textColor },
                },
                xaxis: { tickfont: { size: 11, color: textColor } },
                yaxis: {
                  title: { text: '90-Day Attrition (%)', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                  rangemode: 'tozero',
                },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          )}
        </ChartCard>
      </div>

      {/* Charts Grid Row 3: Retention Factors & Departmental Workforce Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Employee Retention &amp; Attrition Factors"
          subtitle="Pearson correlation (r) with historical 90-day attrition — association only, not guaranteed causation"
        >
          {eligibleHistorical.length === 0 ? (
            <EmptyChartState />
          ) : (
            <PlotlyChart
              style={{ height: 330 }}
              data={[
                {
                  type: 'bar',
                  orientation: 'h',
                  x: retentionFactors.map((f) => Number(f.corr.toFixed(3))),
                  y: retentionFactors.map((f) => f.label),
                  hovertemplate: '%{y}<br>Correlation r = %{x:.3f}<extra></extra>',
                  marker: {
                    color: retentionFactors.map((f) => (f.corr < 0 ? '#10B981' : '#FF6B00')),
                  },
                },
              ]}
              layout={{
                margin: { t: 16, r: 24, b: 44, l: 150 },
                xaxis: {
                  title: {
                    text: 'Correlation with 90d Attrition (Negative = Retention-Linked, Positive = Risk-Linked)',
                    font: { size: 10, color: textColor },
                  },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                  zeroline: true,
                  zerolinecolor: isDark ? '#4B5563' : '#9CA3AF',
                },
                yaxis: {
                  tickfont: { size: 11, color: textColor },
                  automargin: true,
                },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          )}
        </ChartCard>

        <ChartCard
          title="Active Departmental Workforce Distribution"
          subtitle="Current active headcount (1 Dec 2026) segmented by Alberta work location"
        >
          {filteredCurrent.length === 0 ? (
            <EmptyChartState />
          ) : (
            <PlotlyChart
              style={{ height: 330 }}
              data={deptDistribution.traces}
              layout={{
                barmode: 'stack',
                margin: { t: 16, r: 16, b: 70, l: 48 },
                legend: {
                  orientation: 'h',
                  y: 1.12,
                  font: { size: 11, color: textColor },
                },
                xaxis: {
                  tickangle: -25,
                  tickfont: { size: 10, color: textColor },
                  automargin: true,
                },
                yaxis: {
                  title: { text: 'Active Employees', font: { size: 11, color: textColor } },
                  tickfont: { size: 10, color: textColor },
                  gridcolor: gridColor,
                  rangemode: 'tozero',
                },
                hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
              }}
            />
          )}
        </ChartCard>
      </div>

      {/* Correlation Heat Map */}
      <ChartCard
        title="Workforce Variable Correlation Heat Map"
        subtitle="Pairwise Pearson correlations across eligible historical observations · Statistical association does not establish direct causality"
      >
        {eligibleHistorical.length < 5 ? (
          <EmptyChartState />
        ) : (
          <PlotlyChart
            style={{ height: 440 }}
            data={[
              {
                type: 'heatmap',
                z: correlationMatrix.z,
                x: correlationMatrix.labels,
                y: correlationMatrix.labels,
                text: correlationMatrix.text as unknown as string[],
                texttemplate: '%{text}',
                textfont: { size: 10 },
                colorscale: [
                  [0, '#06B6D4'],
                  [0.5, isDark ? '#1F242D' : '#F8F9FC'],
                  [1, '#FF6B00'],
                ],
                zmin: -1,
                zmax: 1,
                hovertemplate: '%{y} vs %{x}<br>Pearson r = %{z:.2f}<extra></extra>',
              },
            ]}
            layout={{
              margin: { t: 16, r: 24, b: 90, l: 115 },
              xaxis: {
                tickangle: -30,
                tickfont: { size: 10, color: textColor },
                automargin: true,
              },
              yaxis: {
                tickfont: { size: 10, color: textColor },
                autorange: 'reversed',
                automargin: true,
              },
              hoverlabel: { bgcolor: hoverBg, font: { color: textColor } },
            }}
          />
        )}
      </ChartCard>

      {/* Methodological Footer Note */}
      <div className="flex items-start gap-2.5 text-xs text-neutral-500 dark:text-neutral-400 pt-1">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-neutral-400" />
        <p>
          Analytical note: Dataset values are synthetic and designed for demonstration at Forge Oil and Gas (reference date {dataset.referenceDate}). Historical snapshot dates reflect follow-up evaluation cohorts rather than monthly headcount totals. Observed correlations reflect statistical associations, not guaranteed causal relationships.
        </p>
      </div>
    </div>
  );
};

const FilterSelect: React.FC<{
  label: string;
  value: string;
  options: string[];
  onChange: (val: string) => void;
}> = ({ label, value, options, onChange }) => (
  <label className="flex flex-col gap-0.5">
    <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400 px-1">
      {label}
    </span>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 px-2.5 rounded-lg text-xs font-medium bg-[#F8F9FC] dark:bg-[#1B1F26] border border-neutral-200 dark:border-neutral-700 text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
    >
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  </label>
);

const ChartCard: React.FC<{
  title: string;
  subtitle: string;
  children: React.ReactNode;
}> = ({ title, subtitle, children }) => (
  <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
    <div className="mb-3">
      <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
        {title}
      </h3>
      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>
    </div>
    <div className="flex-1 min-h-[240px]">{children}</div>
  </section>
);

const EmptyChartState: React.FC = () => (
  <div className="h-[260px] flex items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
    No matching records for the current filter selection.
  </div>
);
