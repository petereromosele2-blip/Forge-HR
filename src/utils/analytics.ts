import { EmployeeRecord, FilterState } from '../types/workforce';
import { TrainedAttritionPipeline, predictSingleHorizon } from '../ml/attritionModel';

export function filterRecords(records: EmployeeRecord[], filters: FilterState): EmployeeRecord[] {
  return records.filter((r) => {
    if (filters.department !== 'All' && r.Department !== filters.department) return false;
    if (filters.jobRole !== 'All' && r.Job_Role !== filters.jobRole) return false;
    if (filters.workLocation !== 'All' && r.Work_Location !== filters.workLocation) return false;
    if (filters.shiftPattern !== 'All' && r.Shift_Pattern !== filters.shiftPattern) return false;
    return true;
  });
}

export function meanOf(records: EmployeeRecord[], selector: (r: EmployeeRecord) => number): number {
  const vals = records.map(selector).filter((v) => Number.isFinite(v));
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) {
      sumX += xs[i];
      sumY += ys[i];
      count++;
    }
  }
  if (count < 3) return 0;
  const mx = sumX / count;
  const my = sumY / count;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) {
      const a = xs[i] - mx;
      const b = ys[i] - my;
      num += a * b;
      dx += a * a;
      dy += b * b;
    }
  }
  const denom = Math.sqrt(dx * dy);
  return denom === 0 ? 0 : num / denom;
}

export interface HorizonForecastSummary {
  expectedDepartures: number;
  ciLower: number;
  ciUpper: number;
  expectedCostCAD: number;
  costCiLower: number;
  costCiUpper: number;
}

export function computeWorkforceForecast(
  records: EmployeeRecord[],
  pipeline: TrainedAttritionPipeline,
  horizon: 30 | 60 | 90
): HorizonForecastSummary | null {
  const model =
    horizon === 30 ? pipeline.model30 : horizon === 60 ? pipeline.model60 : pipeline.model90;
  if (!model.supported) return null;

  let sumP = 0;
  let varP = 0;
  let sumCost = 0;
  let varCost = 0;

  for (const emp of records) {
    const p = predictSingleHorizon(emp, model);
    const c = Number.isFinite(emp.Estimated_Replacement_Cost_CAD)
      ? emp.Estimated_Replacement_Cost_CAD
      : emp.Annual_Salary_CAD * 0.45;
    sumP += p;
    varP += p * (1 - p);
    sumCost += p * c;
    varCost += p * (1 - p) * c * c;
  }

  const seP = Math.sqrt(varP);
  const seCost = Math.sqrt(varCost);

  return {
    expectedDepartures: sumP,
    ciLower: Math.max(0, sumP - 1.96 * seP),
    ciUpper: Math.min(records.length, sumP + 1.96 * seP),
    expectedCostCAD: sumCost,
    costCiLower: Math.max(0, sumCost - 1.96 * seCost),
    costCiUpper: sumCost + 1.96 * seCost,
  };
}

export function formatCAD(amount: number, compact = false): string {
  if (compact) {
    if (amount >= 1_000_000) {
      return `$${(amount / 1_000_000).toFixed(2)}M`;
    }
    if (amount >= 1_000) {
      return `$${Math.round(amount / 1_000).toLocaleString('en-CA')}K`;
    }
  }
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
    maximumFractionDigits: 0,
  }).format(amount);
}
