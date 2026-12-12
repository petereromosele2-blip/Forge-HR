import Papa from 'papaparse';
import { EmployeeRecord, ParsedDataset, RecordType } from '../types/workforce';

export const REFERENCE_SNAPSHOT_DATE = '2026-12-01';

const REQUIRED_COLUMNS = [
  'Employee_ID',
  'Record_Type',
  'Snapshot_Date',
  'Department',
  'Job_Role',
  'Work_Location',
  'Work_Arrangement',
  'Shift_Pattern',
  'Employment_Type',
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
  'Estimated_Replacement_Cost_CAD',
  'Attrition_Within_90_Days',
  'Exit_Date',
  'Employment_Status',
];

function parseNumeric(val: unknown): number {
  if (val === null || val === undefined || val === '') return Number.NaN;
  const n = Number(String(val).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : Number.NaN;
}

function normalizeRecordType(raw: string): RecordType | null {
  const clean = raw.trim().toLowerCase();
  if (clean === 'historical') return 'Historical';
  if (clean === 'current') return 'Current';
  if (clean === 'recent exit' || clean === 'recent_exit' || clean === 'recentexit') {
    return 'Recent Exit';
  }
  return null;
}

export function parseWorkforceCSV(csvText: string, sourceName = 'Forge_Oil_and_Gas_Employee_Attrition.csv'): ParsedDataset {
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error(`CSV parsing failed: ${parsed.errors[0].message}`);
  }

  const fields = parsed.meta.fields ?? [];
  const missingCols = REQUIRED_COLUMNS.filter((col) => !fields.includes(col));
  if (missingCols.length > 0) {
    throw new Error(`Missing required CSV columns: ${missingCols.join(', ')}`);
  }

  const warnings: string[] = [];
  const allRecords: EmployeeRecord[] = [];
  let skippedRows = 0;

  for (const row of parsed.data) {
    const recType = normalizeRecordType(row.Record_Type ?? '');
    if (!recType || !row.Employee_ID?.trim()) {
      skippedRows++;
      continue;
    }

    const attrRaw = (row.Attrition_Within_90_Days ?? '').trim();
    const attrVal = attrRaw === '' ? null : Number(attrRaw);

    const salary = parseNumeric(row.Annual_Salary_CAD);
    const estCostRaw = parseNumeric(row.Estimated_Replacement_Cost_CAD);
    const estCost = Number.isFinite(estCostRaw)
      ? estCostRaw
      : Number.isFinite(salary)
      ? Math.round(salary * 0.45)
      : Number.NaN;

    allRecords.push({
      Employee_ID: row.Employee_ID.trim(),
      Record_Type: recType,
      Snapshot_Date: (row.Snapshot_Date ?? '').trim(),
      Department: (row.Department ?? '').trim() || 'Unknown',
      Job_Role: (row.Job_Role ?? '').trim() || 'Unknown',
      Work_Location: (row.Work_Location ?? '').trim() || 'Unknown',
      Work_Arrangement: (row.Work_Arrangement ?? '').trim() || 'Office',
      Shift_Pattern: (row.Shift_Pattern ?? '').trim() || 'Day',
      Employment_Type: (row.Employment_Type ?? '').trim() || 'Permanent',
      Hire_Date: (row.Hire_Date ?? '').trim(),
      Tenure_Months: parseNumeric(row.Tenure_Months),
      Annual_Salary_CAD: salary,
      Overtime_Hours_Last_30_Days: parseNumeric(row.Overtime_Hours_Last_30_Days),
      Workload_Score: parseNumeric(row.Workload_Score),
      Job_Satisfaction_Score: parseNumeric(row.Job_Satisfaction_Score),
      Work_Life_Balance_Score: parseNumeric(row.Work_Life_Balance_Score),
      Manager_Support_Score: parseNumeric(row.Manager_Support_Score),
      Engagement_Score: parseNumeric(row.Engagement_Score),
      Performance_Rating: parseNumeric(row.Performance_Rating),
      Training_Hours_Last_90_Days: parseNumeric(row.Training_Hours_Last_90_Days),
      Absence_Days_Last_90_Days: parseNumeric(row.Absence_Days_Last_90_Days),
      Months_Since_Last_Promotion: parseNumeric(row.Months_Since_Last_Promotion),
      Estimated_Replacement_Cost_CAD: estCost,
      Attrition_Within_90_Days: attrVal === 0 || attrVal === 1 ? attrVal : null,
      Exit_Date: (row.Exit_Date ?? '').trim() || null,
      Employment_Status: (row.Employment_Status ?? '').trim() || 'Active',
    });
  }

  if (skippedRows > 0) {
    warnings.push(`Skipped ${skippedRows} row(s) with invalid Record_Type or Employee_ID.`);
  }

  const historical = allRecords.filter((r) => r.Record_Type === 'Historical');
  const current = allRecords.filter((r) => r.Record_Type === 'Current');
  const recentExits = allRecords.filter((r) => r.Record_Type === 'Recent Exit');

  if (historical.length < 30) {
    throw new Error(`Insufficient Historical records (${historical.length}) to train an attrition model. At least 30 historical observations are required.`);
  }
  if (current.length === 0) {
    throw new Error('No Current employee records found in CSV.');
  }

  const currentDates = current.map((r) => r.Snapshot_Date).filter(Boolean).sort();
  const referenceDate =
    currentDates.includes(REFERENCE_SNAPSHOT_DATE)
      ? REFERENCE_SNAPSHOT_DATE
      : currentDates[currentDates.length - 1] || REFERENCE_SNAPSHOT_DATE;

  return {
    allRecords,
    historical,
    current,
    recentExits,
    referenceDate,
    sourceName,
    warnings,
  };
}
