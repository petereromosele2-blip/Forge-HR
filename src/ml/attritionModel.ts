import {
  EmployeeProfileInput,
  EmployeeRecord,
  FeatureImportance,
  ModelMetrics,
  PredictionResult,
  WhatIfParams,
} from '../types/workforce';

export const NUMERICAL_FEATURES = [
  'Tenure_Months',
  'Annual_Salary_CAD',
  'Overtime_Hours_Last_30_Days',
  'Workload_Score',
  'Job_Satisfaction_Score',
  'Work_Life_Balance_Score',
  'Manager_Support_Score',
  'Engagement_Score',
  'Performance_Rating',
  'Training_Hours_Last_90_Days',
  'Absence_Days_Last_90_Days',
  'Months_Since_Last_Promotion',
] as const;

export const CATEGORICAL_FEATURES = [
  'Department',
  'Job_Role',
  'Work_Location',
  'Work_Arrangement',
  'Shift_Pattern',
  'Employment_Type',
] as const;

export const FEATURE_LABELS: Record<string, string> = {
  Tenure_Months: 'Tenure (Months)',
  Annual_Salary_CAD: 'Annual Salary (CAD)',
  Overtime_Hours_Last_30_Days: 'Monthly Overtime (hrs)',
  Workload_Score: 'Workload Score',
  Job_Satisfaction_Score: 'Job Satisfaction',
  Work_Life_Balance_Score: 'Work-Life Balance',
  Manager_Support_Score: 'Manager Support',
  Engagement_Score: 'Engagement Score',
  Performance_Rating: 'Performance Rating',
  Training_Hours_Last_90_Days: 'Training Hours (90d)',
  Absence_Days_Last_90_Days: 'Absence Days (90d)',
  Months_Since_Last_Promotion: 'Months Since Promotion',
  Department: 'Department',
  Job_Role: 'Job Role',
  Work_Location: 'Work Location',
  Work_Arrangement: 'Work Arrangement',
  Shift_Pattern: 'Shift Pattern',
  Employment_Type: 'Employment Type',
};

export const EXCLUDED_FIELDS_DOC = [
  { field: 'Employee_ID', reason: 'Unique employee identifier (no predictive generalizability)' },
  { field: 'Record_Type / Snapshot_Date / Hire_Date', reason: 'Cohort metadata & chronological split keys' },
  { field: 'Attrition_Within_90_Days / Exit_Date / Employment_Status', reason: 'Target & post-outcome leakage fields' },
  { field: 'Estimated_Replacement_Cost_CAD', reason: 'Financial outcome / replacement-cost valuation field' },
  { field: 'Protected Attributes', reason: 'Excluded by policy to prevent discriminatory scoring' },
];

interface Preprocessor {
  numMedians: Record<string, number>;
  numMeans: Record<string, number>;
  numStds: Record<string, number>;
  catModes: Record<string, string>;
  catOneHot: Array<{ col: string; category: string; featureKey: string; label: string }>;
  featureKeys: string[];
  featureLabels: string[];
  rawFeatures: string[];
}

export interface LogisticHorizonModel {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  preprocessor: Preprocessor;
  weights: number[];
  bias: number;
  metrics: ModelMetrics;
  featureImportances: FeatureImportance[];
}

export interface TrainedAttritionPipeline {
  model90: LogisticHorizonModel;
  model60: LogisticHorizonModel;
  model30: LogisticHorizonModel;
  representativeProfile: EmployeeProfileInput;
  availableOptions: {
    departments: string[];
    jobRoles: string[];
    locations: string[];
    arrangements: string[];
    shifts: string[];
    employmentTypes: string[];
  };
  horizonSupportNotes: string[];
}

function sigmoid(z: number): number {
  if (z >= 35) return 1 - 1e-15;
  if (z <= -35) return 1e-15;
  return 1 / (1 + Math.exp(-z));
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function mode(vals: string[]): string {
  const counts = new Map<string, number>();
  for (const v of vals) {
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let best = '';
  let bestCount = -1;
  for (const [k, c] of counts.entries()) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
}

function daysBetween(dateA: string, dateB: string): number {
  const tA = Date.parse(dateA);
  const tB = Date.parse(dateB);
  if (Number.isNaN(tA) || Number.isNaN(tB)) return Number.NaN;
  return (tB - tA) / (1000 * 60 * 60 * 24);
}

function fitPreprocessor(trainRows: Array<EmployeeRecord | EmployeeProfileInput>): Preprocessor {
  const numMedians: Record<string, number> = {};
  const numMeans: Record<string, number> = {};
  const numStds: Record<string, number> = {};

  for (const col of NUMERICAL_FEATURES) {
    const valid = trainRows.map((r) => r[col]).filter((v) => Number.isFinite(v));
    const med = median(valid);
    numMedians[col] = med;

    const imputed = trainRows.map((r) => (Number.isFinite(r[col]) ? r[col] : med));
    const mean = imputed.reduce((a, b) => a + b, 0) / (imputed.length || 1);
    const variance =
      imputed.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / (imputed.length || 1);
    const std = Math.sqrt(variance) || 1;

    numMeans[col] = mean;
    numStds[col] = std;
  }

  const catModes: Record<string, string> = {};
  const catOneHot: Array<{ col: string; category: string; featureKey: string; label: string }> = [];

  for (const col of CATEGORICAL_FEATURES) {
    const validCats = trainRows
      .map((r) => String(r[col] ?? '').trim())
      .filter((v) => v.length > 0 && v !== 'Unknown');
    const m = mode(validCats) || 'Unknown';
    catModes[col] = m;

    const uniqueCats = [...new Set(validCats)].sort();
    // Skip zero-variance single-category columns (e.g., Employment_Type = Permanent only)
    if (uniqueCats.length > 1) {
      // Reference-drop encoding (drop first alphabetically to avoid multicollinearity)
      for (let i = 1; i < uniqueCats.length; i++) {
        const cat = uniqueCats[i];
        catOneHot.push({
          col,
          category: cat,
          featureKey: `${col}=${cat}`,
          label: `${FEATURE_LABELS[col] ?? col}: ${cat}`,
        });
      }
    }
  }

  const featureKeys: string[] = [
    ...NUMERICAL_FEATURES,
    ...catOneHot.map((c) => c.featureKey),
  ];
  const featureLabels: string[] = [
    ...NUMERICAL_FEATURES.map((c) => FEATURE_LABELS[c] ?? c),
    ...catOneHot.map((c) => c.label),
  ];
  const rawFeatures: string[] = [
    ...NUMERICAL_FEATURES,
    ...catOneHot.map((c) => c.col),
  ];

  return {
    numMedians,
    numMeans,
    numStds,
    catModes,
    catOneHot,
    featureKeys,
    featureLabels,
    rawFeatures,
  };
}

function transformRow(
  row: EmployeeRecord | EmployeeProfileInput,
  prep: Preprocessor
): number[] {
  const vec: number[] = [];
  for (const col of NUMERICAL_FEATURES) {
    const raw = row[col];
    const imputed = Number.isFinite(raw) ? raw : prep.numMedians[col];
    vec.push((imputed - prep.numMeans[col]) / prep.numStds[col]);
  }
  for (const oh of prep.catOneHot) {
    const rawCat = String((row as unknown as Record<string, unknown>)[oh.col] ?? '').trim();
    const imputedCat = rawCat && rawCat !== 'Unknown' ? rawCat : prep.catModes[oh.col];
    vec.push(imputedCat === oh.category ? 1 : 0);
  }
  return vec;
}

function fitLogisticRegression(
  X: number[][],
  y: number[],
  l2Lambda = 1.5,
  epochs = 450,
  lr = 0.08
): { weights: number[]; bias: number } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const weights = new Array<number>(d).fill(0);

  // Initialize bias to log-odds of training prevalence
  const posCount = y.reduce((a, b) => a + b, 0);
  const p0 = Math.min(Math.max(posCount / (n || 1), 0.01), 0.99);
  let bias = Math.log(p0 / (1 - p0));

  // Adam optimizer for stable, deterministic convergence on standardized + one-hot features
  const mW = new Array<number>(d).fill(0);
  const vW = new Array<number>(d).fill(0);
  let mB = 0;
  let vB = 0;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;

  for (let epoch = 1; epoch <= epochs; epoch++) {
    const gradW = new Array<number>(d).fill(0);
    let gradB = 0;

    for (let i = 0; i < n; i++) {
      const xi = X[i];
      let z = bias;
      for (let j = 0; j < d; j++) {
        z += weights[j] * xi[j];
      }
      const pred = sigmoid(z);
      const err = pred - y[i];
      gradB += err;
      for (let j = 0; j < d; j++) {
        if (xi[j] !== 0) {
          gradW[j] += err * xi[j];
        }
      }
    }

    const invN = 1 / (n || 1);
    gradB *= invN;
    mB = beta1 * mB + (1 - beta1) * gradB;
    vB = beta2 * vB + (1 - beta2) * gradB * gradB;
    const mBHat = mB / (1 - Math.pow(beta1, epoch));
    const vBHat = vB / (1 - Math.pow(beta2, epoch));
    bias -= (lr * mBHat) / (Math.sqrt(vBHat) + eps);

    for (let j = 0; j < d; j++) {
      const g = gradW[j] * invN + (l2Lambda * weights[j]) * invN;
      mW[j] = beta1 * mW[j] + (1 - beta1) * g;
      vW[j] = beta2 * vW[j] + (1 - beta2) * g * g;
      const mHat = mW[j] / (1 - Math.pow(beta1, epoch));
      const vHat = vW[j] / (1 - Math.pow(beta2, epoch));
      weights[j] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
    }
  }

  return { weights, bias };
}

function computeRocAuc(yTrue: number[], yProb: number[]): number {
  const pairs = yTrue.map((y, idx) => ({ y, p: yProb[idx] }));
  const totalPos = pairs.filter((a) => a.y === 1).length;
  const totalNeg = pairs.length - totalPos;
  if (totalPos === 0 || totalNeg === 0) return 0.5;

  // Mann-Whitney U / rank-based AUC handles ties accurately
  pairs.sort((a, b) => a.p - b.p);
  let rankSumPos = 0;
  let i = 0;
  while (i < pairs.length) {
    let j = i;
    while (j + 1 < pairs.length && pairs[j + 1].p === pairs[i].p) {
      j++;
    }
    const avgRank = (i + 1 + (j + 1)) / 2;
    for (let k = i; k <= j; k++) {
      if (pairs[k].y === 1) {
        rankSumPos += avgRank;
      }
    }
    i = j + 1;
  }

  return (rankSumPos - (totalPos * (totalPos + 1)) / 2) / (totalPos * totalNeg);
}

function evaluateMetrics(
  horizonDays: 30 | 60 | 90,
  yTrue: number[],
  yProb: number[],
  trainSize: number,
  positiveTrain: number,
  trainDateRange: string,
  testDateRange: string
): ModelMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let brierSum = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const y = yTrue[i];
    const p = yProb[i];
    brierSum += (p - y) * (p - y);
    const pred = p >= 0.5 ? 1 : 0;
    if (pred === 1 && y === 1) tp++;
    else if (pred === 1 && y === 0) fp++;
    else if (pred === 0 && y === 0) tn++;
    else fn++;
  }

  const total = yTrue.length || 1;
  const accuracy = (tp + tn) / total;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const rocAuc = computeRocAuc(yTrue, yProb);
  const brierScore = brierSum / total;

  return {
    horizonDays,
    supported: true,
    trainSize,
    testSize: yTrue.length,
    positiveTrain,
    positiveTest: yTrue.filter((v) => v === 1).length,
    trainDateRange,
    testDateRange,
    accuracy,
    precision,
    recall,
    f1,
    rocAuc,
    brierScore,
  };
}

function trainHorizonModel(
  historical: EmployeeRecord[],
  referenceDate: string,
  horizonDays: 30 | 60 | 90
): LogisticHorizonModel {
  const eligible: Array<{ row: EmployeeRecord; label: number }> = [];

  for (const row of historical) {
    if (row.Attrition_Within_90_Days === null) continue;
    const followUp = daysBetween(row.Snapshot_Date, referenceDate);
    if (!Number.isFinite(followUp) || followUp < horizonDays) continue;

    if (horizonDays === 90) {
      eligible.push({ row, label: row.Attrition_Within_90_Days });
    } else {
      if (row.Attrition_Within_90_Days === 0) {
        eligible.push({ row, label: 0 });
      } else {
        if (!row.Exit_Date) continue;
        const exitDays = daysBetween(row.Snapshot_Date, row.Exit_Date);
        if (!Number.isFinite(exitDays) || exitDays < 0) continue;
        eligible.push({ row, label: exitDays <= horizonDays ? 1 : 0 });
      }
    }
  }

  eligible.sort((a, b) => a.row.Snapshot_Date.localeCompare(b.row.Snapshot_Date));

  const posTotal = eligible.filter((e) => e.label === 1).length;
  if (eligible.length < 60 || posTotal < 12) {
    const emptyPrep = fitPreprocessor(historical);
    return {
      horizonDays,
      supported: false,
      unsupportedReason: `Insufficient verified ${horizonDays}-day events (${posTotal} positives across ${eligible.length} eligible observations) for reliable modeling.`,
      preprocessor: emptyPrep,
      weights: [],
      bias: 0,
      metrics: {
        horizonDays,
        supported: false,
        unsupportedReason: `Insufficient ${horizonDays}-day follow-up/exit events.`,
        trainSize: 0,
        testSize: 0,
        positiveTrain: 0,
        positiveTest: 0,
        trainDateRange: 'N/A',
        testDateRange: 'N/A',
        accuracy: 0,
        precision: 0,
        recall: 0,
        f1: 0,
        rocAuc: 0,
        brierScore: 0,
      },
      featureImportances: [],
    };
  }

  // Chronological 80/20 split respecting snapshot date boundaries where possible
  const splitIdx = Math.floor(eligible.length * 0.8);
  const trainSet = eligible.slice(0, splitIdx);
  const testSet = eligible.slice(splitIdx);

  const prep = fitPreprocessor(trainSet.map((e) => e.row));
  const XTrain = trainSet.map((e) => transformRow(e.row, prep));
  const yTrain = trainSet.map((e) => e.label);
  const XTest = testSet.map((e) => transformRow(e.row, prep));
  const yTest = testSet.map((e) => e.label);

  const l2 = horizonDays === 90 ? 1.5 : 2.5;
  const { weights, bias } = fitLogisticRegression(XTrain, yTrain, l2, 500, 0.07);

  const testProbs = XTest.map((x) => {
    let z = bias;
    for (let j = 0; j < weights.length; j++) z += weights[j] * x[j];
    return sigmoid(z);
  });

  const trainDateRange = `${trainSet[0].row.Snapshot_Date} to ${trainSet[trainSet.length - 1].row.Snapshot_Date}`;
  const testDateRange = `${testSet[0].row.Snapshot_Date} to ${testSet[testSet.length - 1].row.Snapshot_Date}`;

  const metrics = evaluateMetrics(
    horizonDays,
    yTest,
    testProbs,
    trainSet.length,
    yTrain.filter((v) => v === 1).length,
    trainDateRange,
    testDateRange
  );

  const featureImportances: FeatureImportance[] = prep.featureKeys
    .map((key, idx) => ({
      feature: key,
      label: prep.featureLabels[idx],
      rawFeature: prep.rawFeatures[idx],
      weight: weights[idx],
      absWeight: Math.abs(weights[idx]),
      oddsRatio: Math.exp(weights[idx]),
      direction: (weights[idx] >= 0 ? 'increases_risk' : 'reduces_risk') as
        | 'increases_risk'
        | 'reduces_risk',
    }))
    .sort((a, b) => b.absWeight - a.absWeight);

  return {
    horizonDays,
    supported: true,
    preprocessor: prep,
    weights,
    bias,
    metrics,
    featureImportances,
  };
}

export function predictSingleHorizon(
  row: EmployeeRecord | EmployeeProfileInput,
  model: LogisticHorizonModel
): number {
  if (!model.supported) return 0;
  const vec = transformRow(row, model.preprocessor);
  let z = model.bias;
  for (let j = 0; j < model.weights.length; j++) {
    z += model.weights[j] * vec[j];
  }
  return sigmoid(z);
}

export function buildRepresentativeProfile(current: EmployeeRecord[]): EmployeeProfileInput {
  const prep = fitPreprocessor(current);
  return {
    Department: prep.catModes['Department'] || 'Engineering',
    Job_Role: prep.catModes['Job_Role'] || 'Project Engineer',
    Work_Location: prep.catModes['Work_Location'] || 'Calgary',
    Work_Arrangement: prep.catModes['Work_Arrangement'] || 'Office',
    Shift_Pattern: prep.catModes['Shift_Pattern'] || 'Day',
    Employment_Type: prep.catModes['Employment_Type'] || 'Permanent',
    Tenure_Months: Math.round(prep.numMedians['Tenure_Months']),
    Annual_Salary_CAD: Math.round(prep.numMedians['Annual_Salary_CAD']),
    Overtime_Hours_Last_30_Days: Math.round(prep.numMedians['Overtime_Hours_Last_30_Days']),
    Workload_Score: Math.round(prep.numMedians['Workload_Score']),
    Job_Satisfaction_Score: Math.round(prep.numMedians['Job_Satisfaction_Score']),
    Work_Life_Balance_Score: Math.round(prep.numMedians['Work_Life_Balance_Score']),
    Manager_Support_Score: Math.round(prep.numMedians['Manager_Support_Score']),
    Engagement_Score: Math.round(prep.numMedians['Engagement_Score']),
    Performance_Rating: Math.round(prep.numMedians['Performance_Rating']),
    Training_Hours_Last_90_Days: Math.round(prep.numMedians['Training_Hours_Last_90_Days']),
    Absence_Days_Last_90_Days: Math.round(prep.numMedians['Absence_Days_Last_90_Days']),
    Months_Since_Last_Promotion: Math.round(prep.numMedians['Months_Since_Last_Promotion']),
  };
}

export function trainAttritionPipeline(
  historical: EmployeeRecord[],
  current: EmployeeRecord[],
  referenceDate: string
): TrainedAttritionPipeline {
  const model90 = trainHorizonModel(historical, referenceDate, 90);
  const model60 = trainHorizonModel(historical, referenceDate, 60);
  const model30 = trainHorizonModel(historical, referenceDate, 30);

  const allPool = [...historical, ...current];
  const uniqueSorted = (vals: string[]) => [...new Set(vals.filter(Boolean))].sort();

  const horizonSupportNotes: string[] = [];
  if (model30.supported && model60.supported && model90.supported) {
    horizonSupportNotes.push(
      `All 30-day (${model30.metrics.positiveTrain + model30.metrics.positiveTest} events), 60-day (${model60.metrics.positiveTrain + model60.metrics.positiveTest} events), and 90-day (${model90.metrics.positiveTrain + model90.metrics.positiveTest} events) models are supported by verified Exit_Date and follow-up records.`
    );
  } else {
    if (!model30.supported) horizonSupportNotes.push(model30.unsupportedReason ?? '30-day horizon unsupported.');
    if (!model60.supported) horizonSupportNotes.push(model60.unsupportedReason ?? '60-day horizon unsupported.');
  }

  return {
    model90,
    model60,
    model30,
    representativeProfile: buildRepresentativeProfile(current),
    availableOptions: {
      departments: uniqueSorted(allPool.map((r) => r.Department)),
      jobRoles: uniqueSorted(allPool.map((r) => r.Job_Role)),
      locations: uniqueSorted(allPool.map((r) => r.Work_Location)),
      arrangements: uniqueSorted(allPool.map((r) => r.Work_Arrangement)),
      shifts: uniqueSorted(allPool.map((r) => r.Shift_Pattern)),
      employmentTypes: uniqueSorted(allPool.map((r) => r.Employment_Type)),
    },
    horizonSupportNotes,
  };
}

export function applyWhatIfScenario(
  record: EmployeeRecord,
  params: WhatIfParams
): EmployeeRecord {
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  return {
    ...record,
    Annual_Salary_CAD: record.Annual_Salary_CAD * (1 + params.salaryIncreasePct / 100),
    Overtime_Hours_Last_30_Days: Math.max(
      0,
      record.Overtime_Hours_Last_30_Days - params.overtimeReductionHours
    ),
    Job_Satisfaction_Score: clamp(record.Job_Satisfaction_Score + params.satisfactionBoost, 1, 5),
    Workload_Score: clamp(record.Workload_Score - params.workloadReduction, 1, 5),
    Manager_Support_Score: clamp(record.Manager_Support_Score + params.managerSupportBoost, 1, 5),
  };
}

export function scoreProfileFull(
  profile: EmployeeProfileInput,
  pipeline: TrainedAttritionPipeline
): PredictionResult {
  const rawProb90 = predictSingleHorizon(profile, pipeline.model90);
  const rawProb60 = pipeline.model60.supported
    ? predictSingleHorizon(profile, pipeline.model60)
    : null;
  const rawProb30 = pipeline.model30.supported
    ? predictSingleHorizon(profile, pipeline.model30)
    : null;

  let prob90 = rawProb90;
  let prob60 = rawProb60;
  let prob30 = rawProb30;
  let consistencyAdjusted = false;

  if (prob60 !== null && prob60 > prob90) {
    prob60 = prob90;
    consistencyAdjusted = true;
  }
  if (prob30 !== null) {
    const upper = prob60 !== null ? prob60 : prob90;
    if (prob30 > upper) {
      prob30 = upper;
      consistencyAdjusted = true;
    }
  }

  const retentionProb90 = Math.max(0, 1 - prob90);

  const riskTier: PredictionResult['riskTier'] =
    prob90 >= 0.55
      ? 'High'
      : prob90 >= 0.35
      ? 'Elevated'
      : prob90 >= 0.18
      ? 'Moderate'
      : 'Low';

  // Likely resignation window via cumulative probability differences
  let likelyWindow: PredictionResult['likelyWindow'];
  if (prob30 !== null && prob60 !== null) {
    const b0_30 = Math.max(0, prob30);
    const b31_60 = Math.max(0, prob60 - prob30);
    const b61_90 = Math.max(0, prob90 - prob60);
    const b90Plus = Math.max(0, 1 - prob90);

    const riskBuckets = [
      { window: '0–30 Days', probability: b0_30 },
      { window: '31–60 Days', probability: b31_60 },
      { window: '61–90 Days', probability: b61_90 },
    ];
    const peakBucket = [...riskBuckets].sort((a, b) => b.probability - a.probability)[0];

    const label =
      prob90 < 0.2
        ? 'Low 90-day resignation risk (most likely retained beyond 90 days)'
        : `Highest short-term hazard in ${peakBucket.window} (${(peakBucket.probability * 100).toFixed(1)}% incremental share)`;

    likelyWindow = {
      label,
      supported: true,
      buckets: [
        ...riskBuckets,
        { window: 'Retained (>90 Days)', probability: b90Plus },
      ],
    };
  } else {
    likelyWindow = {
      label: '90-day cumulative horizon only (intermediate 30/60-day windows unsupported by data)',
      supported: false,
      reason: 'Insufficient 30-day or 60-day exit date coverage to compute sub-horizon window differences.',
      buckets: [
        { window: '0–90 Days', probability: prob90 },
        { window: 'Retained (>90 Days)', probability: retentionProb90 },
      ],
    };
  }

  // Local feature contributions from the 90-day model
  const prep = pipeline.model90.preprocessor;
  const vec = transformRow(profile, prep);
  const drivers = prep.featureKeys
    .map((key, idx) => {
      const contribution = pipeline.model90.weights[idx] * vec[idx];
      const rawCol = prep.rawFeatures[idx];
      const rawVal = (profile as unknown as Record<string, unknown>)[rawCol];
      const valueDisplay =
        typeof rawVal === 'number'
          ? rawCol === 'Annual_Salary_CAD'
            ? `$${rawVal.toLocaleString('en-CA')}`
            : String(rawVal)
          : String(rawVal ?? '');

      return {
        feature: key,
        label: prep.featureLabels[idx],
        valueDisplay,
        contribution,
        isActiveCategorical: !key.includes('=') || vec[idx] === 1,
        direction: (contribution >= 0 ? 'increases_risk' : 'reduces_risk') as
          | 'increases_risk'
          | 'reduces_risk',
      };
    })
    .filter((d) => d.isActiveCategorical && Math.abs(d.contribution) > 0.01)
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .slice(0, 6)
    .map(({ feature, label, valueDisplay, contribution, direction }) => ({
      feature,
      label,
      valueDisplay,
      contribution,
      direction,
    }));

  return {
    prob30,
    prob60,
    prob90,
    rawProb30,
    rawProb60,
    rawProb90,
    consistencyAdjusted,
    retentionProb90,
    riskTier,
    likelyWindow,
    topDrivers: drivers,
  };
}
