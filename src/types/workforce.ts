export type RecordType = 'Historical' | 'Current' | 'Recent Exit';

export interface EmployeeRecord {
  Employee_ID: string;
  Record_Type: RecordType;
  Snapshot_Date: string;
  Department: string;
  Job_Role: string;
  Work_Location: string;
  Work_Arrangement: string;
  Shift_Pattern: string;
  Employment_Type: string;
  Hire_Date: string;
  Tenure_Months: number;
  Annual_Salary_CAD: number;
  Overtime_Hours_Last_30_Days: number;
  Workload_Score: number;
  Job_Satisfaction_Score: number;
  Work_Life_Balance_Score: number;
  Manager_Support_Score: number;
  Engagement_Score: number;
  Performance_Rating: number;
  Training_Hours_Last_90_Days: number;
  Absence_Days_Last_90_Days: number;
  Months_Since_Last_Promotion: number;
  Estimated_Replacement_Cost_CAD: number;
  Attrition_Within_90_Days: number | null;
  Exit_Date: string | null;
  Employment_Status: string;
}

export interface ParsedDataset {
  allRecords: EmployeeRecord[];
  historical: EmployeeRecord[];
  current: EmployeeRecord[];
  recentExits: EmployeeRecord[];
  referenceDate: string;
  sourceName: string;
  warnings: string[];
}

export interface FilterState {
  department: string;
  jobRole: string;
  workLocation: string;
  shiftPattern: string;
}

export interface ModelMetrics {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  trainSize: number;
  testSize: number;
  positiveTrain: number;
  positiveTest: number;
  trainDateRange: string;
  testDateRange: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
  brierScore: number;
}

export interface FeatureImportance {
  feature: string;
  label: string;
  rawFeature: string;
  weight: number;
  absWeight: number;
  oddsRatio: number;
  direction: 'increases_risk' | 'reduces_risk';
}

export interface PredictionResult {
  prob30: number | null;
  prob60: number | null;
  prob90: number;
  rawProb30: number | null;
  rawProb60: number | null;
  rawProb90: number;
  consistencyAdjusted: boolean;
  retentionProb90: number;
  riskTier: 'Low' | 'Moderate' | 'Elevated' | 'High';
  likelyWindow: {
    label: string;
    supported: boolean;
    reason?: string;
    buckets: Array<{
      window: string;
      probability: number;
    }>;
  };
  topDrivers: Array<{
    feature: string;
    label: string;
    valueDisplay: string;
    contribution: number;
    direction: 'increases_risk' | 'reduces_risk';
  }>;
}

export interface WhatIfParams {
  salaryIncreasePct: number;
  overtimeReductionHours: number;
  satisfactionBoost: number;
  workloadReduction: number;
  managerSupportBoost: number;
}

export interface EmployeeProfileInput {
  Department: string;
  Job_Role: string;
  Work_Location: string;
  Work_Arrangement: string;
  Shift_Pattern: string;
  Employment_Type: string;
  Tenure_Months: number;
  Annual_Salary_CAD: number;
  Overtime_Hours_Last_30_Days: number;
  Workload_Score: number;
  Job_Satisfaction_Score: number;
  Work_Life_Balance_Score: number;
  Manager_Support_Score: number;
  Engagement_Score: number;
  Performance_Rating: number;
  Training_Hours_Last_90_Days: number;
  Absence_Days_Last_90_Days: number;
  Months_Since_Last_Promotion: number;
}
