import React, { useMemo, useState } from 'react';
import {
  UserCheck,
  Sparkles,
  ShieldAlert,
  Clock,
  TrendingDown,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';
import { EmployeeProfileInput, PredictionResult } from '../types/workforce';
import { TrainedAttritionPipeline, scoreProfileFull } from '../ml/attritionModel';

interface AttritionSimulatorProps {
  pipeline: TrainedAttritionPipeline;
  theme: 'light' | 'dark';
}

interface SimulatorAiResponse {
  plainLanguageSummary: string;
  factorCommentary: string;
  supportiveActions: string[];
}

interface SampleProfile {
  id: string;
  title: string;
  subtitle: string;
  profile: EmployeeProfileInput;
}

const SAMPLE_PROFILES: SampleProfile[] = [
  {
    id: 'field-overtime',
    title: 'Profile A · High-Overtime Field Operator',
    subtitle: 'Fort McMurray · Rotational · High Workload',
    profile: {
      Department: 'Production',
      Job_Role: 'Production Operator',
      Work_Location: 'Fort McMurray',
      Work_Arrangement: 'Field',
      Shift_Pattern: 'Rotational',
      Employment_Type: 'Permanent',
      Tenure_Months: 38,
      Annual_Salary_CAD: 96000,
      Overtime_Hours_Last_30_Days: 27,
      Workload_Score: 5,
      Job_Satisfaction_Score: 1,
      Work_Life_Balance_Score: 1,
      Manager_Support_Score: 2,
      Engagement_Score: 42,
      Performance_Rating: 4,
      Training_Hours_Last_90_Days: 10,
      Absence_Days_Last_90_Days: 4,
      Months_Since_Last_Promotion: 36,
    },
  },
  {
    id: 'calgary-it',
    title: 'Profile B · Mid-Tenure Calgary IT Analyst',
    subtitle: 'Calgary · Day Shift · Stalled Progression',
    profile: {
      Department: 'Corporate IT',
      Job_Role: 'IT Analyst',
      Work_Location: 'Calgary',
      Work_Arrangement: 'Office',
      Shift_Pattern: 'Day',
      Employment_Type: 'Permanent',
      Tenure_Months: 64,
      Annual_Salary_CAD: 102000,
      Overtime_Hours_Last_30_Days: 21,
      Workload_Score: 4,
      Job_Satisfaction_Score: 2,
      Work_Life_Balance_Score: 2,
      Manager_Support_Score: 2,
      Engagement_Score: 54,
      Performance_Rating: 4,
      Training_Hours_Last_90_Days: 12,
      Absence_Days_Last_90_Days: 3,
      Months_Since_Last_Promotion: 48,
    },
  },
  {
    id: 'engaged-eng',
    title: 'Profile C · Engaged Senior Project Engineer',
    subtitle: 'Calgary · Balanced Workload · Strong Support',
    profile: {
      Department: 'Engineering',
      Job_Role: 'Project Engineer',
      Work_Location: 'Calgary',
      Work_Arrangement: 'Office',
      Shift_Pattern: 'Day',
      Employment_Type: 'Permanent',
      Tenure_Months: 112,
      Annual_Salary_CAD: 144000,
      Overtime_Hours_Last_30_Days: 6,
      Workload_Score: 2,
      Job_Satisfaction_Score: 5,
      Work_Life_Balance_Score: 4,
      Manager_Support_Score: 5,
      Engagement_Score: 91,
      Performance_Rating: 5,
      Training_Hours_Last_90_Days: 44,
      Absence_Days_Last_90_Days: 1,
      Months_Since_Last_Promotion: 14,
    },
  },
];

export const AttritionSimulator: React.FC<AttritionSimulatorProps> = ({ pipeline }) => {
  const [activeSampleId, setActiveSampleId] = useState<string>(SAMPLE_PROFILES[0].id);
  const [profile, setProfile] = useState<EmployeeProfileInput>(SAMPLE_PROFILES[0].profile);
  const [showAdvancedModelInputs, setShowAdvancedModelInputs] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Predicted result (initial run on first sample profile)
  const [result, setResult] = useState<PredictionResult>(() =>
    scoreProfileFull(SAMPLE_PROFILES[0].profile, pipeline)
  );
  const [predictedProfile, setPredictedProfile] = useState<EmployeeProfileInput>(
    SAMPLE_PROFILES[0].profile
  );

  const [aiExplanation, setAiExplanation] = useState<SimulatorAiResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const validateProfile = (p: EmployeeProfileInput): string | null => {
    if (!Number.isFinite(p.Annual_Salary_CAD) || p.Annual_Salary_CAD < 30000 || p.Annual_Salary_CAD > 500000) {
      return 'Annual Salary (CAD) must be between $30,000 and $500,000.';
    }
    if (!Number.isFinite(p.Tenure_Months) || p.Tenure_Months < 0 || p.Tenure_Months > 600) {
      return 'Employee Tenure must be between 0 and 600 months.';
    }
    if (!Number.isFinite(p.Overtime_Hours_Last_30_Days) || p.Overtime_Hours_Last_30_Days < 0 || p.Overtime_Hours_Last_30_Days > 160) {
      return 'Monthly Overtime must be between 0 and 160 hours.';
    }
    if (!Number.isFinite(p.Engagement_Score) || p.Engagement_Score < 0 || p.Engagement_Score > 100) {
      return 'Engagement Score must be between 0 and 100.';
    }
    return null;
  };

  const handleLoadSample = (sample: SampleProfile) => {
    setActiveSampleId(sample.id);
    setProfile(sample.profile);
    setValidationError(null);
    const nextRes = scoreProfileFull(sample.profile, pipeline);
    setResult(nextRes);
    setPredictedProfile(sample.profile);
    setAiExplanation(null);
    setAiError(null);
  };

  const runPredictionAndExplain = async (explainWithAi = true) => {
    const err = validateProfile(profile);
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    const nextResult = scoreProfileFull(profile, pipeline);
    setResult(nextResult);
    setPredictedProfile(profile);

    if (!explainWithAi) return;
    setAiLoading(true);
    setAiError(null);

    try {
      const res = await fetch('/api/insights/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          simulationContext: {
            hypotheticalProfile: profile,
            predictions: {
              prob30DaysPct: nextResult.prob30 !== null ? Number((nextResult.prob30 * 100).toFixed(1)) : null,
              prob60DaysPct: nextResult.prob60 !== null ? Number((nextResult.prob60 * 100).toFixed(1)) : null,
              prob90DaysPct: Number((nextResult.prob90 * 100).toFixed(1)),
              retentionBeyond90DaysPct: Number((nextResult.retentionProb90 * 100).toFixed(1)),
              riskTier: nextResult.riskTier,
              likelyResignationWindow: nextResult.likelyWindow.label,
              windowBuckets: nextResult.likelyWindow.buckets.map((b) => ({
                window: b.window,
                probabilityPct: Number((b.probability * 100).toFixed(1)),
              })),
            },
            topModelDrivers: nextResult.topDrivers,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate AI explanation.');
      }
      setAiExplanation(data as SimulatorAiResponse);
    } catch (e: unknown) {
      setAiError(e instanceof Error ? e.message : 'Unable to fetch AI explanation.');
    } finally {
      setAiLoading(false);
    }
  };

  // Deterministic supportive retention recommendations grounded in profile inputs
  const localRecommendations = useMemo(() => {
    const recs: string[] = [];
    if (predictedProfile.Overtime_Hours_Last_30_Days >= 18 || predictedProfile.Workload_Score >= 4) {
      recs.push('Rebalance shift coverage and cap sustained monthly overtime below 15 hours to mitigate burnout.');
    }
    if (predictedProfile.Job_Satisfaction_Score <= 3 || predictedProfile.Engagement_Score < 65) {
      recs.push('Schedule a structured stay-interview and role-alignment check-in focused on day-to-day blockers.');
    }
    if (predictedProfile.Manager_Support_Score <= 3) {
      recs.push('Provide supervisor coaching and bi-weekly 1:1 mentoring cadence to strengthen leadership support.');
    }
    if (predictedProfile.Months_Since_Last_Promotion >= 30) {
      recs.push('Conduct a career-path and compensation progression review, including cross-training or credentialing.');
    }
    if (predictedProfile.Training_Hours_Last_90_Days < 15) {
      recs.push('Allocate protected upskilling hours (technical safety or leadership training) over the next quarter.');
    }
    if (recs.length === 0) {
      recs.push('Maintain current workload balance, recognize strong engagement, and sustain regular career development check-ins.');
    }
    return recs.slice(0, 4);
  }, [predictedProfile]);

  const hasUnpredictedEdits =
    JSON.stringify(profile) !== JSON.stringify(predictedProfile);

  // Circular SVG Gauge calculations
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - result.prob90);
  const gaugeColor =
    result.prob90 >= 0.55
      ? '#DC2626'
      : result.prob90 >= 0.35
      ? '#FF6B00'
      : result.prob90 >= 0.18
      ? '#F59E0B'
      : '#10B981';

  return (
    <div className="space-y-6">
      {/* Header & Ethical Boundary Notice */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#FF6B00] dark:text-[#FF8C42]">
            Hypothetical Profile Simulation · Supportive Retention Planning Only
          </p>
          <h2 className="mt-1 font-display font-bold text-2xl sm:text-3xl tracking-tight text-[#171717] dark:text-white text-balance">
            Employee Attrition Simulator
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl">
            Test hypothetical working conditions through the trained preprocessing and multi-horizon logistic models to understand attrition risk drivers and supportive interventions.
          </p>
        </div>

        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl px-4 py-3 flex items-start gap-2.5 max-w-md">
          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            Restricted to hypothetical profiles and educational workforce demonstrations. Never use individual model outputs to rank identifiable employees or make adverse employment decisions.
          </p>
        </div>
      </div>

      {/* 3 Preloaded Sample Profile Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {SAMPLE_PROFILES.map((sample) => {
          const isSelected = activeSampleId === sample.id;
          return (
            <button
              key={sample.id}
              type="button"
              onClick={() => handleLoadSample(sample)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                isSelected
                  ? 'bg-[#FFF0E5] border-[#FF6B00] dark:bg-[#FF6B00]/15 dark:border-[#FF8C42]'
                  : 'bg-white dark:bg-[#14171C] border-neutral-200 dark:border-neutral-800 hover:border-[#FF8C42]'
              }`}
            >
              <div className="font-display font-semibold text-sm text-[#171717] dark:text-white">
                {sample.title}
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                {sample.subtitle}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Two-Column Workspace: Left Form / Right Prediction Results */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Input Form */}
        <section className="xl:col-span-6 bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-[#FF6B00]" />
              <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
                Hypothetical Employee Profile
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowAdvancedModelInputs((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-[#FF6B00] dark:text-neutral-400"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showAdvancedModelInputs ? 'Hide Extra Inputs' : 'Show All Model Inputs'}
            </button>
          </div>

          {validationError && (
            <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Core Categorical Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SelectField
              label="Department"
              value={profile.Department}
              options={pipeline.availableOptions.departments}
              onChange={(v) => setProfile((p) => ({ ...p, Department: v }))}
            />
            <SelectField
              label="Job Role"
              value={profile.Job_Role}
              options={pipeline.availableOptions.jobRoles}
              onChange={(v) => setProfile((p) => ({ ...p, Job_Role: v }))}
            />
            <SelectField
              label="Work Location"
              value={profile.Work_Location}
              options={pipeline.availableOptions.locations}
              onChange={(v) => setProfile((p) => ({ ...p, Work_Location: v }))}
            />
            <SelectField
              label="Shift Pattern"
              value={profile.Shift_Pattern}
              options={pipeline.availableOptions.shifts}
              onChange={(v) => setProfile((p) => ({ ...p, Shift_Pattern: v }))}
            />
          </div>

          {/* Numeric Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <NumberField
              label="Annual Salary (CAD)"
              value={profile.Annual_Salary_CAD}
              min={30000}
              max={500000}
              step={1000}
              onChange={(v) => setProfile((p) => ({ ...p, Annual_Salary_CAD: v }))}
            />
            <NumberField
              label="Tenure (Months)"
              value={profile.Tenure_Months}
              min={0}
              max={600}
              step={1}
              onChange={(v) => setProfile((p) => ({ ...p, Tenure_Months: v }))}
            />
            <NumberField
              label="Months Since Promotion"
              value={profile.Months_Since_Last_Promotion}
              min={0}
              max={240}
              step={1}
              onChange={(v) => setProfile((p) => ({ ...p, Months_Since_Last_Promotion: v }))}
            />
          </div>

          {/* Sliders for Working Conditions */}
          <div className="space-y-3.5 pt-1">
            <ProfileSlider
              label="Monthly Overtime (Last 30 Days)"
              display={`${profile.Overtime_Hours_Last_30_Days} hrs`}
              value={profile.Overtime_Hours_Last_30_Days}
              min={0}
              max={45}
              step={1}
              onChange={(v) => setProfile((p) => ({ ...p, Overtime_Hours_Last_30_Days: v }))}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ProfileSlider
                label="Workload Score"
                display={`${profile.Workload_Score} / 5`}
                value={profile.Workload_Score}
                min={1}
                max={5}
                step={1}
                onChange={(v) => setProfile((p) => ({ ...p, Workload_Score: v }))}
              />
              <ProfileSlider
                label="Job Satisfaction"
                display={`${profile.Job_Satisfaction_Score} / 5`}
                value={profile.Job_Satisfaction_Score}
                min={1}
                max={5}
                step={1}
                onChange={(v) => setProfile((p) => ({ ...p, Job_Satisfaction_Score: v }))}
              />
              <ProfileSlider
                label="Work-Life Balance"
                display={`${profile.Work_Life_Balance_Score} / 5`}
                value={profile.Work_Life_Balance_Score}
                min={1}
                max={5}
                step={1}
                onChange={(v) => setProfile((p) => ({ ...p, Work_Life_Balance_Score: v }))}
              />
              <ProfileSlider
                label="Manager Support"
                display={`${profile.Manager_Support_Score} / 5`}
                value={profile.Manager_Support_Score}
                min={1}
                max={5}
                step={1}
                onChange={(v) => setProfile((p) => ({ ...p, Manager_Support_Score: v }))}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ProfileSlider
                label="Employee Engagement"
                display={`${profile.Engagement_Score} / 100`}
                value={profile.Engagement_Score}
                min={10}
                max={100}
                step={1}
                onChange={(v) => setProfile((p) => ({ ...p, Engagement_Score: v }))}
              />
              <ProfileSlider
                label="Performance Rating"
                display={`${profile.Performance_Rating} / 5`}
                value={profile.Performance_Rating}
                min={1}
                max={5}
                step={1}
                onChange={(v) => setProfile((p) => ({ ...p, Performance_Rating: v }))}
              />
            </div>
            <ProfileSlider
              label="Training Hours (Last 90 Days)"
              display={`${profile.Training_Hours_Last_90_Days} hrs`}
              value={profile.Training_Hours_Last_90_Days}
              min={0}
              max={80}
              step={1}
              onChange={(v) => setProfile((p) => ({ ...p, Training_Hours_Last_90_Days: v }))}
            />
          </div>

          {/* Transparent Optional / Model-Required Fields */}
          {showAdvancedModelInputs && (
            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
              <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Additional Model Feature Inputs (Editable Defaults)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <SelectField
                  label="Work Arrangement"
                  value={profile.Work_Arrangement}
                  options={pipeline.availableOptions.arrangements}
                  onChange={(v) => setProfile((p) => ({ ...p, Work_Arrangement: v }))}
                />
                <SelectField
                  label="Employment Type"
                  value={profile.Employment_Type}
                  options={pipeline.availableOptions.employmentTypes}
                  onChange={(v) => setProfile((p) => ({ ...p, Employment_Type: v }))}
                />
                <NumberField
                  label="Absence Days (90d)"
                  value={profile.Absence_Days_Last_90_Days}
                  min={0}
                  max={45}
                  step={1}
                  onChange={(v) => setProfile((p) => ({ ...p, Absence_Days_Last_90_Days: v }))}
                />
              </div>
            </div>
          )}

          {/* Primary Orange Predict CTA */}
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => runPredictionAndExplain(true)}
              disabled={aiLoading}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-[#FF6B00] text-white hover:bg-[#E56000] active:scale-[0.99] transition-all shadow-sm disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              {aiLoading ? 'Running Model & AI Explanation...' : 'Predict Employee Attrition'}
            </button>
            {hasUnpredictedEdits && (
              <button
                type="button"
                onClick={() => runPredictionAndExplain(false)}
                className="px-4 py-3 rounded-xl text-xs font-semibold border border-neutral-200 dark:border-neutral-700 hover:border-[#FF6B00] text-neutral-700 dark:text-neutral-200 transition-colors whitespace-nowrap"
              >
                Quick Score Only
              </button>
            )}
          </div>
        </section>

        {/* Prediction Output Panel */}
        <div className="xl:col-span-6 space-y-6">
          {/* Gauge & Multi-Horizon Forecast Timeline */}
          <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 sm:p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
                  Predicted Attrition &amp; Retention Outlook
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {predictedProfile.Department} · {predictedProfile.Job_Role} · {predictedProfile.Work_Location}
                </p>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-md ${
                  result.riskTier === 'High'
                    ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                    : result.riskTier === 'Elevated'
                    ? 'bg-[#FFF0E5] text-[#C84E00] dark:bg-[#FF6B00]/20 dark:text-[#FF8C42]'
                    : result.riskTier === 'Moderate'
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                }`}
              >
                {result.riskTier} Risk Tier
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
              {/* Animated Circular Probability Gauge */}
              <div className="sm:col-span-5 flex flex-col items-center justify-center">
                <div className="relative w-40 h-40 flex items-center justify-center">
                  <svg className="w-40 h-40 -rotate-90" viewBox="0 0 160 160">
                    <circle
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke="currentColor"
                      className="text-neutral-100 dark:text-neutral-800"
                      strokeWidth="14"
                    />
                    <circle
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={gaugeColor}
                      strokeWidth="14"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeOffset}
                      style={{ transition: 'stroke-dashoffset 550ms cubic-bezier(0.16, 1, 0.3, 1), stroke 300ms' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-display font-bold text-3xl text-[#171717] dark:text-white tabular-nums">
                      {(result.prob90 * 100).toFixed(1)}%
                    </span>
                    <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                      90-Day Exit Risk
                    </span>
                  </div>
                </div>
                <div className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {(result.retentionProb90 * 100).toFixed(1)}% estimated 90-day retention
                </div>
              </div>

              {/* Cumulative Timeline Bars */}
              <div className="sm:col-span-7 space-y-3.5">
                <TimelineProbRow
                  label="Within 30 Days"
                  prob={result.prob30}
                  unsupported={!pipeline.model30.supported}
                  colorClass="bg-cyan-500"
                />
                <TimelineProbRow
                  label="Within 60 Days"
                  prob={result.prob60}
                  unsupported={!pipeline.model60.supported}
                  colorClass="bg-amber-500"
                />
                <TimelineProbRow
                  label="Within 90 Days (Cumulative)"
                  prob={result.prob90}
                  unsupported={false}
                  colorClass="bg-[#FF6B00]"
                />
                <TimelineProbRow
                  label="Remaining Employed (>90 Days)"
                  prob={result.retentionProb90}
                  unsupported={false}
                  colorClass="bg-emerald-500"
                />
                {result.consistencyAdjusted && (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Cumulative monotonicity bounding applied so 30d ≤ 60d ≤ 90d probabilities remain mathematically consistent.
                  </p>
                )}
              </div>
            </div>

            {/* Most Likely Resignation Window (Incremental Cumulative Differences) */}
            <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#171717] dark:text-white">
                <Clock className="w-4 h-4 text-[#FF6B00]" />
                <span>Estimated Horizon Outlook &amp; Window Breakdown</span>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                {result.likelyWindow.label}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {result.likelyWindow.buckets.map((b) => (
                  <div
                    key={b.window}
                    className="p-3 rounded-lg bg-[#F8F9FC] dark:bg-[#1B1F26] border border-neutral-200 dark:border-neutral-800"
                  >
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {b.window}
                    </div>
                    <div className="mt-0.5 font-display font-bold text-base text-[#171717] dark:text-white tabular-nums">
                      {(b.probability * 100).toFixed(1)}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Main Workplace Factors Influencing Prediction */}
          <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
                Main Workplace Factors Influencing This Prediction
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Profile-level log-odds contributions from the trained 90-day model
              </p>
            </div>

            <div className="space-y-2.5">
              {result.topDrivers.map((d) => {
                const isRisk = d.direction === 'increases_risk';
                const widthPct = Math.min(100, Math.round((Math.abs(d.contribution) / 1.5) * 100));
                return (
                  <div key={d.feature} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
                        {isRisk ? (
                          <TrendingUp className="w-3.5 h-3.5 text-[#FF6B00]" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5 text-emerald-500" />
                        )}
                        {d.label} ({d.valueDisplay})
                      </span>
                      <span
                        className={`font-mono-tabular font-medium ${
                          isRisk
                            ? 'text-[#FF6B00] dark:text-[#FF8C42]'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {d.contribution >= 0 ? '+' : ''}
                        {d.contribution.toFixed(2)} log-odds
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${isRisk ? 'bg-[#FF6B00]' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.max(8, widthPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Supportive Retention Interventions + Gemini Business Explanation */}
          <section className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#FF6B00]" />
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-white">
                  Plain-Language Interpretation &amp; Supportive Interventions
                </h3>
              </div>
              {!aiExplanation && !aiLoading && (
                <button
                  type="button"
                  onClick={() => runPredictionAndExplain(true)}
                  className="text-xs font-semibold text-[#FF6B00] hover:underline whitespace-nowrap"
                >
                  Explain with Gemini
                </button>
              )}
            </div>

            {aiError && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                {aiError}
              </div>
            )}

            {aiLoading ? (
              <div className="space-y-2.5 animate-pulse">
                <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-5/6" />
                <div className="h-4 bg-neutral-100 dark:bg-neutral-800/70 rounded w-full" />
                <div className="h-4 bg-neutral-100 dark:bg-neutral-800/70 rounded w-2/3" />
              </div>
            ) : aiExplanation ? (
              <div className="space-y-3 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                <p>{aiExplanation.plainLanguageSummary}</p>
                <p className="text-neutral-600 dark:text-neutral-400">
                  {aiExplanation.factorCommentary}
                </p>
                <div className="pt-2 space-y-1.5">
                  <div className="font-semibold text-[#171717] dark:text-white">
                    Recommended Supportive Actions
                  </div>
                  {aiExplanation.supportiveActions.map((act, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{act}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-neutral-600 dark:text-neutral-400">
                <div className="font-semibold text-[#171717] dark:text-white">
                  Recommended Supportive Actions (Based on Profile Conditions)
                </div>
                {localRecommendations.map((rec, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{rec}</span>
                  </div>
                ))}
                <p className="text-[11px] text-neutral-500 pt-1">
                  Click &ldquo;Predict Employee Attrition&rdquo; to generate a customized plain-business-language explanation via Gemini.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

const SelectField: React.FC<{
  label: string;
  value: string;
  options: string[];
  onChange: (val: string) => void;
}> = ({ label, value, options, onChange }) => (
  <label className="flex flex-col gap-1">
    <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">{label}</span>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 px-3 rounded-lg text-xs font-medium bg-[#F8F9FC] dark:bg-[#1B1F26] border border-neutral-200 dark:border-neutral-700 text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
    >
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  </label>
);

const NumberField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, onChange }) => (
  <label className="flex flex-col gap-1">
    <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">{label}</span>
    <input
      type="number"
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-9 px-3 rounded-lg text-xs font-mono-tabular font-medium bg-[#F8F9FC] dark:bg-[#1B1F26] border border-neutral-200 dark:border-neutral-700 text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]"
    />
  </label>
);

const ProfileSlider: React.FC<{
  label: string;
  display: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}> = ({ label, display, value, min, max, step, onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-neutral-600 dark:text-neutral-400">{label}</span>
      <span className="font-mono-tabular font-semibold text-[#171717] dark:text-white">
        {display}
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

const TimelineProbRow: React.FC<{
  label: string;
  prob: number | null;
  unsupported: boolean;
  colorClass: string;
}> = ({ label, prob, unsupported, colorClass }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-neutral-700 dark:text-neutral-300">{label}</span>
      <span className="font-mono-tabular font-semibold text-[#171717] dark:text-white">
        {unsupported || prob === null ? 'Unsupported' : `${(prob * 100).toFixed(1)}%`}
      </span>
    </div>
    <div className="h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-300 ${
          unsupported || prob === null ? 'bg-neutral-300 dark:bg-neutral-700' : colorClass
        }`}
        style={{ width: unsupported || prob === null ? '0%' : `${Math.max(2, prob * 100)}%` }}
      />
    </div>
  </div>
);
