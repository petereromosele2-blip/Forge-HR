import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { ParsedDataset } from './types/workforce';
import { parseWorkforceCSV } from './utils/csvParser';
import { TrainedAttritionPipeline, trainAttritionPipeline } from './ml/attritionModel';
import { Layout, NavPage } from './components/Layout';
import { ExecutiveDashboard } from './pages/ExecutiveDashboard';
import { PredictiveAnalytics } from './pages/PredictiveAnalytics';
import { AttritionSimulator } from './pages/AttritionSimulator';

const DEFAULT_CSV_URL = '/assets/aistudio/Forge_Oil_and_Gas_Employee_Attrition_c10d79eb.csv';
const THEME_STORAGE_KEY = 'forge_workforce_theme';

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('executive');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [pipeline, setPipeline] = useState<TrainedAttritionPipeline | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write failure in restricted contexts
    }
  }, [theme]);

  const loadAndTrainFromText = useCallback((csvText: string, sourceName: string) => {
    const parsed = parseWorkforceCSV(csvText, sourceName);
    const trained = trainAttritionPipeline(
      parsed.historical,
      parsed.current,
      parsed.referenceDate
    );
    setDataset(parsed);
    setPipeline(trained);
    setErrorBanner(
      parsed.warnings.length > 0 ? parsed.warnings.join(' ') : null
    );
  }, []);

  const fetchDefaultDataset = useCallback(
    async (asRefresh = false) => {
      if (asRefresh) setIsRefreshing(true);
      else setLoading(true);
      setErrorBanner(null);

      try {
        const res = await fetch(DEFAULT_CSV_URL, { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`Failed to fetch default dataset (HTTP ${res.status}).`);
        }
        const csvText = await res.text();
        loadAndTrainFromText(csvText, 'Forge_Oil_and_Gas_Employee_Attrition.csv');
      } catch (err: unknown) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Unable to load workforce CSV dataset.'
        );
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [loadAndTrainFromText]
  );

  useEffect(() => {
    fetchDefaultDataset(false);
  }, [fetchDefaultDataset]);

  const handleUploadCSV = (file: File) => {
    setErrorBanner(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        loadAndTrainFromText(text, file.name);
      } catch (err: unknown) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Invalid CSV file format.'
        );
      }
    };
    reader.onerror = () => {
      setErrorBanner('Failed to read the uploaded CSV file.');
    };
    reader.readAsText(file);
  };

  return (
    <Layout
      activePage={activePage}
      onSelectPage={setActivePage}
      theme={theme}
      onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      onUploadCSV={handleUploadCSV}
      onRefreshDefault={() => fetchDefaultDataset(true)}
      isRefreshing={isRefreshing}
      datasetMeta={
        dataset
          ? {
              sourceName: dataset.sourceName,
              referenceDate: dataset.referenceDate,
              historicalCount: dataset.historical.length,
              currentCount: dataset.current.length,
              recentExitCount: dataset.recentExits.length,
            }
          : null
      }
    >
      {errorBanner && (
        <div className="mb-6 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 flex items-start justify-between gap-3 text-sm text-red-800 dark:text-red-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
            <div>
              <span className="font-semibold">Dataset Notice: </span>
              <span>{errorBanner}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/40"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading || !dataset || !pipeline ? (
        <div className="space-y-6 animate-pulse">
          <div className="h-10 bg-neutral-200 dark:bg-neutral-800 rounded-lg w-1/3" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl"
              />
            ))}
          </div>
          <div className="h-72 bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl" />
        </div>
      ) : (
        <>
          {activePage === 'executive' && (
            <ExecutiveDashboard dataset={dataset} pipeline={pipeline} theme={theme} />
          )}
          {activePage === 'predictive' && (
            <PredictiveAnalytics dataset={dataset} pipeline={pipeline} theme={theme} />
          )}
          {activePage === 'simulator' && (
            <AttritionSimulator pipeline={pipeline} theme={theme} />
          )}
        </>
      )}
    </Layout>
  );
}
