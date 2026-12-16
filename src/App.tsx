
import { useEffect, useMemo, useState } from 'react';
import './App.css';

type Model = {
  name: string;
  provider: string;
  tier: string;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
};

type Workload = {
  id: number;
  provider: string;
  model: string;
  requests: string;
  inputTokens: string;
  outputTokens: string;
  taskType: string;
  qualityRequirement: string;
  repeatedPrefixPercent: string;
  batchEligiblePercent: string;
};

type ParsedWorkload = {
  id?: number | string;
  provider?: string;
  model?: string;
  requests?: number | string;
  inputTokens?: number | string;
  outputTokens?: number | string;
  taskType?: string;
  qualityRequirement?: string;
  repeatedPrefixPercent?: number | string;
  batchEligiblePercent?: number | string;
  inferredFields?: string[];
  needsReview?: boolean;
};

type InferredMetadata = {
  workloadId: number | string;
  fields?: string[];
  needsReview?: boolean;
};

type LineResult = {
  id?: number | string;
  provider?: string;
  model?: string;
  requests?: number;
  inputTokens?: number;
  outputTokens?: number;
  inputCost: number;
  outputCost: number;
  monthlyCost: number;
  yearlyCost?: number;
};

type OptimizationLineResult = {
  id?: number | string;
  provider: string;
  recommendedProvider?: string;
  originalModel: string;
  recommendedModel: string;
  routingModel: string | null;
  routingProvider?: string | null;
  tier: string;
  taskType: string;
  qualityRequirement: string;
  monthlyCost: number;
  optimizedMonthlyCost: number;
  optimizedYearlyCost: number;
  monthlySavings: number;
  annualSavings: number;
  modelSavings: number;
  cachingSavings: number;
  batchSavings: number;
  routingSavings: number;
  capacitySavings: number;
  optimizationDetails: {
    modelDowngrade: boolean;
    cachingApplied: boolean;
    batchApplied: boolean;
    routingApplied: boolean;
    committedCapacityApplied: boolean;
  };
};

type SavingsBreakdown = {
  modelDowngrade: number;
  promptCaching: number;
  batchProcessing: number;
  trafficRouting: number;
  committedCapacity: number;
};

type CalculationSummary = {
  workloadCount: number;
  inputCost: number;
  outputCost: number;
  monthlyCost: number;
  yearlyCost: number;
  currency: string;
  optimizedMonthlyCost?: number;
  optimizedYearlyCost?: number;
  monthlySavings?: number;
  annualSavings?: number;
  savingsPercentage?: number;
  savingsBreakdown?: SavingsBreakdown;
};

type CalculationResponse = {
  success: boolean;
  lineResults: LineResult[];
  optimizationResults?: OptimizationLineResult[];
  summary: CalculationSummary;
  optimizationAssumptions?: {
    cacheDiscount: string;
    batchDiscount: string;
    routingShare: string;
    committedCapacity: string;
    order: string[];
    note: string;
  };
  notice?: string;
  message?: string;
};

type HistoryItem = {
  id: number;
  date: string;
  workloadCount: number;
  monthlyCost: number;
  yearlyCost: number;
  inputCost: number;
  outputCost: number;
  optimizedMonthlyCost?: number;
  annualSavings?: number;
};

const API_URL = 'http://127.0.0.1:5000';

const HISTORY_KEY = 'tokenwise_calculation_history';
const WORKLOAD_KEY = 'tokenwise_workloads';
const THEME_KEY = 'tokenwise_theme';

const TASK_TYPES = [
  'Chat',
  'Classification / Extraction',
  'Summarisation',
  'Code Generation',
  'RAG / Q&A',
  'Agentic / Multi-step',
];

const QUALITY_OPTIONS = [
  'Must stay frontier',
  'Good enough is fine',
  'Cheapest that works',
];

const INFERRED_FIELD_KEYS: Record<string, string[]> = {
  provider: ['provider'],
  model: ['model'],
  requests: ['requests', 'monthlyRequests'],
  inputTokens: ['inputTokens'],
  outputTokens: ['outputTokens'],
  taskType: ['taskType', 'workType'],
  qualityRequirement: ['qualityRequirement'],
  repeatedPrefixPercent: ['repeatedPrefixPercent'],
  batchEligiblePercent: ['batchEligiblePercent'],
};

const defaultWorkload = (id: number): Workload => ({
  id,
  provider: 'OpenAI',
  model: 'GPT-4o',
  requests: '10000',
  inputTokens: '1000',
  outputTokens: '500',
  taskType: 'Chat',
  qualityRequirement: 'Good enough is fine',
  repeatedPrefixPercent: '0',
  batchEligiblePercent: '0',
});

function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  );

  const [showForm, setShowForm] = useState(false);
  const [models, setModels] = useState<Model[]>([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState('');

  const [workloads, setWorkloads] = useState<Workload[]>(() => {
    try {
      const saved = localStorage.getItem(WORKLOAD_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Use the default workload.
    }
    return [defaultWorkload(1)];
  });

  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [simulateCommittedCapacity, setSimulateCommittedCapacity] =
    useState(false);

  const [result, setResult] = useState<CalculationResponse | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isCalculating, setIsCalculating] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Natural-language workload parser state.
  const [aiDescription, setAiDescription] = useState('');
  const [parsedWorkloads, setParsedWorkloads] = useState<ParsedWorkload[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [parseMessage, setParseMessage] = useState('');

  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(WORKLOAD_KEY, JSON.stringify(workloads));
  }, [workloads]);

  useEffect(() => {
    const loadModels = async () => {
      try {
        const response = await fetch(`${API_URL}/api/models`);
        const data = await response.json();

        if (!response.ok || !data.success || !Array.isArray(data.models)) {
          throw new Error(data.message || 'Unable to load model catalogue.');
        }

        setModels(data.models);
        setModelsError('');

        setWorkloads((current) =>
          current.map((workload) => {
            const validModel = data.models.find(
              (item: Model) =>
                item.provider === workload.provider &&
                item.name === workload.model
            );

            if (validModel) return workload;

            const firstModel = data.models.find(
              (item: Model) => item.provider === workload.provider
            );

            return firstModel
              ? { ...workload, model: firstModel.name }
              : {
                  ...workload,
                  provider: data.models[0].provider,
                  model: data.models[0].name,
                };
          })
        );
      } catch (err) {
        setModelsError(
          err instanceof Error
            ? err.message
            : 'Unable to connect to the model catalogue.'
        );
      } finally {
        setModelsLoading(false);
      }
    };

    loadModels();
  }, []);

  const providers = useMemo(
    () => [...new Set(models.map((item) => item.provider))],
    [models]
  );

  const formatCurrency = (amount: number | undefined) =>
    `$${Number(amount || 0).toFixed(4)}`;

  const toggleTheme = () => {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'));
  };

  const updateWorkload = (
    id: number,
    field: keyof Workload,
    value: string
  ) => {
    setWorkloads((current) =>
      current.map((item) => {
        if (item.id !== id) return item;

        if (field === 'provider') {
          const firstModel = models.find(
            (model) => model.provider === value
          );

          return {
            ...item,
            provider: value,
            model: firstModel?.name || '',
          };
        }

        return { ...item, [field]: value };
      })
    );

    setResult(null);
    setError('');
    setAiAnalysis('');
  };

  // Parse a natural-language description using the local backend parser.
  const parseAIWorkloads = async () => {
    setParseError('');
    setParseMessage('');
    setParsedWorkloads([]);

    if (!aiDescription.trim()) {
      setParseError('Describe your AI usage before generating workloads.');
      return;
    }

    if (aiDescription.trim().length < 10) {
      setParseError('Please provide a little more detail about your AI usage.');
      return;
    }

    setIsParsing(true);

    try {
      const response = await fetch(`${API_URL}/api/parse-workloads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: aiDescription.trim() }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Unable to parse your description.');
      }

      const extracted: ParsedWorkload[] = Array.isArray(data.workloads)
        ? data.workloads
        : Array.isArray(data.parsedWorkloads)
          ? data.parsedWorkloads
          : [];

      if (extracted.length === 0) {
        throw new Error(
          'The parser did not identify any workload lines. Try adding more detail.'
        );
      }

      if (extracted.length > 20) {
        throw new Error(
          'The parser returned more than 20 workload lines. Please simplify your description.'
        );
      }

      // The backend returns inference metadata separately from workloads.
      // Attach it to the matching workload using its ID.
      const inferenceMetadata: InferredMetadata[] = Array.isArray(
        data.inferredFields
      )
        ? data.inferredFields
        : [];

      const enrichedWorkloads = extracted.map((workload) => {
        const metadata = inferenceMetadata.find(
          (entry) =>
            String(entry.workloadId) === String(workload.id)
        );

        return {
          ...workload,
          inferredFields:
            metadata?.fields ?? workload.inferredFields ?? [],
          needsReview: metadata?.needsReview ?? false,
        };
      });

      setParsedWorkloads(enrichedWorkloads);

      setParseMessage(
        data.message ||
          `${enrichedWorkloads.length} workload line(s) detected. Review inferred values before importing.`
      );
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to the local workload parser.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  // Check whether a particular field was inferred by the parser.
  const isFieldInferred = (
    item: ParsedWorkload,
    fieldKey: string
  ) => {
    const acceptedKeys = INFERRED_FIELD_KEYS[fieldKey] || [fieldKey];

    return (
      item.inferredFields?.some((field) =>
        acceptedKeys.includes(field)
      ) ?? false
    );
  };

  // Import reviewed parser results without removing existing manual workloads.
  const importParsedWorkloads = () => {
    if (parsedWorkloads.length === 0) return;

    if (workloads.length + parsedWorkloads.length > 20) {
      setParseError(
        `You currently have ${workloads.length} workload(s). Remove some lines before importing ${parsedWorkloads.length} more. The maximum is 20.`
      );
      return;
    }

    if (models.length === 0) {
      setParseError('The model catalogue is not available yet.');
      return;
    }

    const startingId = Math.max(0, ...workloads.map((item) => item.id));

    const imported: Workload[] = parsedWorkloads.map((item, index) => {
      const requestedProvider = String(item.provider || '');
      const providerExists = models.some(
        (model) => model.provider === requestedProvider
      );

      const provider = providerExists
        ? requestedProvider
        : models[0].provider;

      const providerModels = models.filter(
        (model) => model.provider === provider
      );

      const requestedModel = String(item.model || '');
      const matchingModel = providerModels.find(
        (model) => model.name === requestedModel
      );

      const model = matchingModel
        ? matchingModel.name
        : providerModels[0]?.name || models[0].name;

      const validTask = TASK_TYPES.includes(String(item.taskType))
        ? String(item.taskType)
        : 'Chat';

      const validQuality = QUALITY_OPTIONS.includes(
        String(item.qualityRequirement)
      )
        ? String(item.qualityRequirement)
        : 'Good enough is fine';

      const numericString = (
        value: number | string | undefined,
        fallback: string
      ) => {
        if (value === undefined || value === null || value === '') {
          return fallback;
        }
        return String(value);
      };

      return {
        id: startingId + index + 1,
        provider,
        model,
        requests: numericString(item.requests, '10000'),
        inputTokens: numericString(item.inputTokens, '1000'),
        outputTokens: numericString(item.outputTokens, '500'),
        taskType: validTask,
        qualityRequirement: validQuality,
        repeatedPrefixPercent: numericString(
          item.repeatedPrefixPercent,
          '0'
        ),
        batchEligiblePercent: numericString(
          item.batchEligiblePercent,
          '0'
        ),
      };
    });

    setWorkloads((current) => [...current, ...imported]);
    setParsedWorkloads([]);
    setParseError('');
    setParseMessage(
      `${imported.length} workload(s) imported. Review the values in the calculator before calculating.`
    );
    setResult(null);
    setError('');
    setAiAnalysis('');
  };

  const addWorkload = () => {
    if (workloads.length >= 20) {
      setError('You can add a maximum of 20 workload lines.');
      return;
    }

    const nextId = Math.max(0, ...workloads.map((item) => item.id)) + 1;

    setWorkloads((current) => [...current, defaultWorkload(nextId)]);
    setError('');
    setResult(null);
  };

  const removeWorkload = (id: number) => {
    if (workloads.length === 1) {
      setError('At least one workload line is required.');
      return;
    }

    setWorkloads((current) => current.filter((item) => item.id !== id));
    setResult(null);
    setError('');
  };

  const saveHistory = (items: HistoryItem[]) => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
      setHistory(items);
    } catch {
      setError('Unable to save calculation history in this browser.');
    }
  };

  const deleteHistoryItem = (id: number) => {
    saveHistory(history.filter((item) => item.id !== id));
  };

  const clearHistory = () => {
    if (window.confirm('Delete all calculation history?')) {
      saveHistory([]);
    }
  };

  const exportHistory = () => {
    if (history.length === 0) {
      alert('No calculation history available to export.');
      return;
    }

    const headers = [
      'Date',
      'Workload Count',
      'Input Cost USD',
      'Output Cost USD',
      'Monthly Cost USD',
      'Yearly Cost USD',
      'Optimized Monthly Cost USD',
      'Annual Savings USD',
    ];

    const rows = history.map((item) => [
      item.date,
      item.workloadCount,
      item.inputCost,
      item.outputCost,
      item.monthlyCost,
      item.yearlyCost,
      item.optimizedMonthlyCost ?? '',
      item.annualSavings ?? '',
    ]);

    const csv = [headers, ...rows]
      .map((row) =>
        row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');

    const blob = new Blob(['\uFEFF', csv], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'TokenWise_Calculation_History.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const validateWorkloads = () => {
    if (workloads.length < 1 || workloads.length > 20) {
      return 'Add between 1 and 20 workload lines.';
    }

    for (let index = 0; index < workloads.length; index++) {
      const item = workloads[index];
      const line = index + 1;

      const requests = Number(item.requests);
      const input = Number(item.inputTokens);
      const output = Number(item.outputTokens);
      const repeated = Number(item.repeatedPrefixPercent);
      const batch = Number(item.batchEligiblePercent);

      if (
        !item.provider ||
        !item.model ||
        !item.taskType ||
        !item.qualityRequirement
      ) {
        return `Complete all selections in workload ${line}.`;
      }

      if (
        item.requests.trim() === '' ||
        !Number.isFinite(requests) ||
        requests <= 0
      ) {
        return `Enter a valid monthly request count in workload ${line}.`;
      }

      if (
        item.inputTokens.trim() === '' ||
        !Number.isFinite(input) ||
        input < 0
      ) {
        return `Enter valid input tokens in workload ${line}.`;
      }

      if (
        item.outputTokens.trim() === '' ||
        !Number.isFinite(output) ||
        output < 0
      ) {
        return `Enter valid output tokens in workload ${line}.`;
      }

      if (
        item.repeatedPrefixPercent.trim() === '' ||
        !Number.isFinite(repeated) ||
        repeated < 0 ||
        repeated > 100
      ) {
        return `Repeated-prefix percentage must be between 0 and 100 in workload ${line}.`;
      }

      if (
        item.batchEligiblePercent.trim() === '' ||
        !Number.isFinite(batch) ||
        batch < 0 ||
        batch > 100
      ) {
        return `Batch-eligible percentage must be between 0 and 100 in workload ${line}.`;
      }

      const modelExists = models.some(
        (model) =>
          model.name === item.model && model.provider === item.provider
      );

      if (!modelExists) {
        return `Select a valid model in workload ${line}.`;
      }
    }

    return '';
  };

  const calculateCost = async () => {
    setError('');
    setNotice('');
    setResult(null);
    setAiAnalysis('');

    const validationError = validateWorkloads();

    if (validationError) {
      setError(validationError);
      return;
    }

    setIsCalculating(true);

    try {
      const payload = {
        workloads: workloads.map((item) => ({
          id: String(item.id),
          provider: item.provider,
          model: item.model,
          requests: Number(item.requests),
          inputTokens: Number(item.inputTokens),
          outputTokens: Number(item.outputTokens),
          taskType: item.taskType,
          qualityRequirement: item.qualityRequirement,
          repeatedPrefixPercent: Number(item.repeatedPrefixPercent),
          batchEligiblePercent: Number(item.batchEligiblePercent),
        })),
        optimizationOptions: {
          simulateCommittedCapacity,
        },
      };

      const response = await fetch(
        `${API_URL}/api/calculate-workloads`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      const data: CalculationResponse = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Unable to calculate workload costs.');
      }

      setResult(data);
      setNotice(data.notice || '');

      const summary = data.summary;

      const historyItem: HistoryItem = {
        id: Date.now(),
        date: new Date().toLocaleString(),
        workloadCount: summary.workloadCount,
        inputCost: summary.inputCost,
        outputCost: summary.outputCost,
        monthlyCost: summary.monthlyCost,
        yearlyCost: summary.yearlyCost,
        optimizedMonthlyCost: summary.optimizedMonthlyCost,
        annualSavings: summary.annualSavings,
      };

      saveHistory([historyItem, ...history]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to the backend. Please try again.'
      );
    } finally {
      setIsCalculating(false);
    }
  };

  const comparisonForLine = (line: Workload) => {
    const input = Number(line.inputTokens);
    const output = Number(line.outputTokens);
    const requests = Number(line.requests);

    return models
      .filter((item) => item.provider === line.provider)
      .map((item) => {
        const inputCost =
          (input / 1000000) * item.inputPricePerMillion * requests;

        const outputCost =
          (output / 1000000) * item.outputPricePerMillion * requests;

        return {
          name: item.name,
          tier: item.tier,
          total: inputCost + outputCost,
        };
      })
      .sort((a, b) => a.total - b.total);
  };

  const generateInsights = () => {
    if (!result) return;

    setIsAnalyzing(true);

    const summary = result.summary;
    const lines: string[] = [];

    lines.push(
      `Your ${summary.workloadCount} workload line(s) have an estimated baseline monthly cost of ${formatCurrency(summary.monthlyCost)}.`
    );

    if (summary.optimizedMonthlyCost !== undefined) {
      lines.push(
        `The illustrative optimized monthly estimate is ${formatCurrency(summary.optimizedMonthlyCost)}, with estimated monthly savings of ${formatCurrency(summary.monthlySavings)} and annual savings of ${formatCurrency(summary.annualSavings)}.`
      );
    }

    result.optimizationResults?.forEach((line, index) => {
      lines.push(
        `Workload ${index + 1}: ${line.originalModel} is compared with ${line.recommendedModel}. Estimated optimized monthly cost: ${formatCurrency(line.optimizedMonthlyCost)}.`
      );

      if (line.routingModel) {
        lines.push(
          `Workload ${index + 1}: ${line.routingModel} is an illustrative routing alternative. Validate model quality and availability before using it.`
        );
      }
    });

    lines.push(
      'These are deterministic estimates using provisional model prices and illustrative assumptions. They are not guaranteed savings or benchmark-backed quality recommendations.'
    );

    setAiAnalysis(lines.map((line, index) => `${index + 1}. ${line}`).join('\n\n'));
    setIsAnalyzing(false);
  };

  const generatePDF = async () => {
    if (!result) {
      alert('Calculate your costs first.');
      return;
    }

    try {
      const { default: jsPDF } = await import('jspdf');

      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      let y = 22;

      const ensureSpace = (height = 10) => {
        if (y + height > pageHeight - 20) {
          doc.addPage();
          y = 22;
        }
      };

      const heading = (value: string) => {
        ensureSpace(15);
        doc.setFontSize(14);
        doc.setTextColor(20, 150, 125);
        doc.text(value, 20, y);
        y += 9;
      };

      const row = (label: string, value: string) => {
        ensureSpace(9);
        doc.setFontSize(10);
        doc.setTextColor(40, 40, 40);
        doc.text(label, 20, y);
        doc.text(value, pageWidth - 20, y, { align: 'right' });
        y += 7;
      };

      doc.setFontSize(23);
      doc.setTextColor(20, 150, 125);
      doc.text('TokenWise', 20, y);
      y += 10;

      doc.setFontSize(15);
      doc.setTextColor(35, 35, 35);
      doc.text('LLM Cost Analysis Report', 20, y);
      y += 8;

      doc.setFontSize(9);
      doc.setTextColor(110, 110, 110);
      doc.text(`Generated: ${new Date().toLocaleString()}`, 20, y);
      y += 14;

      heading('Baseline Cost Summary');
      row('Number of workloads', String(result.summary.workloadCount));
      row('Input cost', formatCurrency(result.summary.inputCost));
      row('Output cost', formatCurrency(result.summary.outputCost));
      row('Baseline monthly cost', formatCurrency(result.summary.monthlyCost));
      row('Baseline yearly cost', formatCurrency(result.summary.yearlyCost));

      heading('Optimization Summary');
      row(
        'Optimized monthly cost',
        formatCurrency(result.summary.optimizedMonthlyCost)
      );
      row(
        'Optimized yearly cost',
        formatCurrency(result.summary.optimizedYearlyCost)
      );
      row(
        'Estimated monthly savings',
        formatCurrency(result.summary.monthlySavings)
      );
      row(
        'Estimated annual savings',
        formatCurrency(result.summary.annualSavings)
      );
      row(
        'Estimated savings percentage',
        `${Number(result.summary.savingsPercentage || 0).toFixed(2)}%`
      );

      if (result.summary.savingsBreakdown) {
        heading('Savings Breakdown');
        row(
          'Model downgrade',
          formatCurrency(result.summary.savingsBreakdown.modelDowngrade)
        );
        row(
          'Prompt caching',
          formatCurrency(result.summary.savingsBreakdown.promptCaching)
        );
        row(
          'Batch processing',
          formatCurrency(result.summary.savingsBreakdown.batchProcessing)
        );
        row(
          'Traffic routing',
          formatCurrency(result.summary.savingsBreakdown.trafficRouting)
        );
        row(
          'Committed capacity',
          formatCurrency(result.summary.savingsBreakdown.committedCapacity)
        );
      }

      heading('Workload Breakdown');

      result.lineResults.forEach((line, index) => {
        const workload = workloads[index];
        const optimized = result.optimizationResults?.[index];

        if (!workload) return;

        ensureSpace(45);
        doc.setFontSize(11);
        doc.setTextColor(20, 150, 125);
        doc.text(`Workload ${index + 1}: ${workload.model}`, 20, y);
        y += 7;

        row('Provider', workload.provider);
        row('Task type', workload.taskType);
        row('Quality requirement', workload.qualityRequirement);
        row('Monthly requests', workload.requests);
        row('Input tokens per request', workload.inputTokens);
        row('Output tokens per request', workload.outputTokens);
        row('Baseline monthly cost', formatCurrency(line.monthlyCost));

        if (optimized) {
          row('Recommended model', optimized.recommendedModel);
          row(
            'Optimized monthly cost',
            formatCurrency(optimized.optimizedMonthlyCost)
          );
          row(
            'Estimated monthly savings',
            formatCurrency(optimized.monthlySavings)
          );
        }
      });

      if (aiAnalysis) {
        heading('Cost Insights');
        const textLines = doc.splitTextToSize(aiAnalysis, pageWidth - 40);

        textLines.forEach((line: string) => {
          ensureSpace(7);
          doc.setFontSize(9);
          doc.setTextColor(45, 45, 45);
          doc.text(line, 20, y);
          y += 5;
        });
      }

      ensureSpace(25);
      y += 5;
      doc.setFontSize(8);
      doc.setTextColor(110, 110, 110);

      const disclaimer =
        'Disclaimer: Pricing and optimization discounts are provisional illustrative estimates, not verified provider quotes. Caching, batch, routing and committed-capacity eligibility and actual discounts vary by provider, model and contract. Validate model quality before switching.';

      const disclaimerLines = doc.splitTextToSize(disclaimer, pageWidth - 40);
      doc.text(disclaimerLines, 20, y);

      doc.save('TokenWise_Cost_Analysis_Report.pdf');
    } catch (err) {
      console.error('PDF generation failed:', err);
      alert('Unable to generate the PDF report. Please try again.');
    }
  };

  const scrollToAnalysis = () => {
    document.getElementById('cost-analysis')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const totalRequests = workloads.reduce(
    (sum, item) => sum + (Number(item.requests) || 0),
    0
  );

  const savings = result?.summary.savingsBreakdown;

  return (
    <div className={`app ${theme}-theme`}>
      <nav className="navbar">
        <div className="logo">TokenWise.</div>

        <div className="nav-actions">
          <button className="nav-button theme-button" onClick={toggleTheme}>
            {theme === 'dark' ? '☀ Light Mode' : '☾ Dark Mode'}
          </button>

          <button className="nav-button" onClick={() => setShowForm(true)}>
            Calculate Costs
          </button>
        </div>
      </nav>

      <main>
        <section className="hero">
          <p className="hero-tag">LLM COST INTELLIGENCE</p>

          <h1>
            Understand AI Costs.
            <br />
            <span>Optimize Smarter.</span>
          </h1>

          <p className="hero-description">
            Analyze multiple AI workloads, compare model costs, and make
            informed decisions about your AI spending.
          </p>

          <button
            className="primary-button"
            onClick={() => setShowForm(true)}
          >
            Get Started
          </button>
        </section>

        <section className="stats-section">
          <div className="stat-card">
            <h2>{models.length || '—'}</h2>
            <p>Models in Catalogue</p>
          </div>

          <div className="stat-card">
            <h2>{providers.length || '—'}</h2>
            <p>AI Providers</p>
          </div>

          <div className="stat-card">
            <h2>{workloads.length}/20</h2>
            <p>Workload Lines</p>
          </div>
        </section>

        <section className="features-section">
          <h2>Everything You Need to Understand AI Costs</h2>

          <div className="features-grid">
            <div className="feature-card">
              <h3>Natural Language Workload Parser</h3>
              <p>
                Describe your AI usage in plain English and review structured
                workload estimates before importing them.
              </p>
            </div>

            <div className="feature-card">
              <h3>Multiple Workloads</h3>
              <p>
                Estimate costs for up to 20 different AI workloads in one
                calculation.
              </p>
            </div>

            <div className="feature-card">
              <h3>Model Catalogue</h3>
              <p>
                Explore models from OpenAI, Anthropic, Google, Mistral,
                DeepSeek, and Groq.
              </p>
            </div>

            <div className="feature-card">
              <h3>Quality Requirements</h3>
              <p>
                Record whether a workload needs frontier quality or can use
                a lower-cost alternative.
              </p>
            </div>

            <div className="feature-card">
              <h3>Calculation History</h3>
              <p>
                Keep a record of previous multi-workload cost calculations
                in your browser.
              </p>
            </div>

            <div className="feature-card">
              <h3>PDF and CSV Reports</h3>
              <p>
                Export cost summaries and calculation history for further
                analysis.
              </p>
            </div>
          </div>
        </section>

        <section className="history-section">
          <div className="history-heading">
            <h2>Calculation History</h2>

            <div className="history-actions">
              <button className="secondary-button" onClick={exportHistory}>
                Export CSV
              </button>

              <button className="secondary-button" onClick={clearHistory}>
                Clear History
              </button>
            </div>
          </div>

          {history.length === 0 ? (
            <p className="empty-history">
              No calculations yet. Start by analyzing your workloads.
            </p>
          ) : (
            <div className="history-list">
              {history.map((item) => (
                <div className="history-item" key={item.id}>
                  <div>
                    <h3>{item.workloadCount} workload(s)</h3>
                    <p>{item.date}</p>
                    <p>Baseline monthly: {formatCurrency(item.monthlyCost)}</p>
                    <p>Baseline yearly: {formatCurrency(item.yearlyCost)}</p>

                    {item.optimizedMonthlyCost !== undefined && (
                      <>
                        <p>
                          Optimized monthly:{' '}
                          {formatCurrency(item.optimizedMonthlyCost)}
                        </p>
                        <p>
                          Annual savings: {formatCurrency(item.annualSavings)}
                        </p>
                      </>
                    )}
                  </div>

                  <button
                    className="delete-button"
                    onClick={() => deleteHistoryItem(item.id)}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {showForm && (
        <div className="modal-overlay">
          <div className="modal modal-with-results">
            <button
              className="close-button"
              onClick={() => setShowForm(false)}
            >
              ×
            </button>

            <h2>LLM Workload Cost Calculator</h2>
            <p>
              Describe your AI usage or enter workload details manually.
              Your manual workload inputs are saved automatically in this
              browser.
            </p>

            {modelsLoading && <p>Loading model catalogue...</p>}

            {modelsError && (
              <p className="error-message">
                {modelsError} Make sure your backend server is running.
              </p>
            )}

            {!modelsLoading && models.length > 0 && (
              <>
                {/* NATURAL LANGUAGE WORKLOAD PARSER */}
                <div className="analytics-box">
                  <h3 className="analytics-heading">
                    Natural Language Workload Parser
                  </h3>

                  <p>
                    Describe your application and its expected AI usage.
                    The local parser will identify workload details and
                    convert them into structured workload lines. Review
                    inferred values before importing them.
                  </p>

                  <div className="form-group">
                    <label htmlFor="ai-workload-description">
                      Describe your AI usage
                    </label>

                    <textarea
                      id="ai-workload-description"
                      value={aiDescription}
                      onChange={(e) => {
                        setAiDescription(e.target.value);
                        setParseError('');
                      }}
                      rows={5}
                      maxLength={4000}
                      placeholder="Example: I am building a customer support chatbot. It will handle around 20,000 requests per month. Each request uses approximately 1,500 input tokens and 400 output tokens. I also use a separate summarisation workflow for 5,000 documents each month..."
                      style={{
                        width: '100%',
                        minHeight: '130px',
                        padding: '14px',
                        borderRadius: '9px',
                        border: '1px solid #34445a',
                        background: 'var(--dark-bg)',
                        color: 'inherit',
                        resize: 'vertical',
                      }}
                    />

                    <small style={{ color: '#aab6c8' }}>
                      {aiDescription.length}/4000 characters
                    </small>
                  </div>

                  <button
                    className="primary-button"
                    onClick={parseAIWorkloads}
                    disabled={isParsing || !aiDescription.trim()}
                  >
                    {isParsing ? 'Processing description...' : 'Generate Workloads'}
                  </button>

                  {parseError && (
                    <p className="error-message" role="alert">
                      {parseError}
                    </p>
                  )}

                  {parseMessage && (
                    <p
                      style={{
                        marginTop: '15px',
                        color: '#39dcb5',
                        lineHeight: 1.7,
                      }}
                      role="status"
                    >
                      {parseMessage}
                    </p>
                  )}

                  {parsedWorkloads.length > 0 && (
                    <div style={{ marginTop: '22px' }}>
                      <h3 style={{ color: '#39dcb5', marginBottom: '15px' }}>
                        Review Detected Workloads
                      </h3>

                      <p style={{ marginBottom: '15px' }}>
                        Values marked as inferred were filled in by the local
                        parser because they were not explicitly provided.
                        Check these values before importing.
                      </p>

                      {parsedWorkloads.map((item, index) => (
                        <div
                          key={item.id ?? index}
                          style={{
                            border: '1px solid #34445a',
                            borderRadius: '12px',
                            padding: '17px',
                            marginBottom: '15px',
                          }}
                        >
                          <h4
                            style={{
                              color: '#39dcb5',
                              marginBottom: '12px',
                            }}
                          >
                            Workload {index + 1}
                          </h4>

                          {item.needsReview && (
                            <p
                              style={{
                                color: '#e7b85c',
                                fontSize: '13px',
                                marginBottom: '12px',
                              }}
                            >
                              Review required: Some values were inferred or
                              defaulted. Confirm them before importing.
                            </p>
                          )}

                          {(
                            [
                              ['Provider', item.provider, 'provider'],
                              ['Model', item.model, 'model'],
                              ['Monthly requests', item.requests, 'requests'],
                              ['Input tokens per request', item.inputTokens, 'inputTokens'],
                              ['Output tokens per request', item.outputTokens, 'outputTokens'],
                              ['Task type', item.taskType, 'taskType'],
                              ['Quality requirement', item.qualityRequirement, 'qualityRequirement'],
                              ['Repeated prefix %', item.repeatedPrefixPercent, 'repeatedPrefixPercent'],
                              ['Batch eligible %', item.batchEligiblePercent, 'batchEligiblePercent'],
                            ] as [string, unknown, string][]
                          ).map(([label, value, fieldKey]) => {
                            const inferred = isFieldInferred(item, fieldKey);

                            return (
                              <div
                                key={label}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  gap: '12px',
                                  flexWrap: 'wrap',
                                  padding: '7px 0',
                                  borderBottom: '1px solid #34445a',
                                }}
                              >
                                <span>{label}</span>
                                <strong style={{ textAlign: 'right' }}>
                                  {value === undefined || value === null || value === ''
                                    ? 'Not provided'
                                    : String(value)}
                                  {inferred && (
                                    <span
                                      style={{
                                        color: '#e7b85c',
                                        fontSize: '12px',
                                        marginLeft: '7px',
                                      }}
                                    >
                                      (Inferred)
                                    </span>
                                  )}
                                </strong>
                              </div>
                            );
                          })}

                          {item.inferredFields &&
                            item.inferredFields.length > 0 && (
                              <p
                                style={{
                                  marginTop: '12px',
                                  fontSize: '13px',
                                  color: '#e7b85c',
                                }}
                              >
                                Inferred fields:{' '}
                                {item.inferredFields.join(', ')}
                              </p>
                            )}
                        </div>
                      ))}

                      <button
                        className="primary-button"
                        onClick={importParsedWorkloads}
                        disabled={
                          workloads.length + parsedWorkloads.length > 20
                        }
                        style={{ width: '100%' }}
                      >
                        Import Reviewed Workloads
                      </button>

                      <button
                        className="secondary-button"
                        onClick={() => {
                          setParsedWorkloads([]);
                          setParseError('');
                          setParseMessage('Parser results discarded.');
                        }}
                        style={{ width: '100%', marginTop: '10px' }}
                      >
                        Discard Results
                      </button>
                    </div>
                  )}
                </div>

                {/* MANUAL WORKLOAD ENTRY */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                    marginBottom: '20px',
                  }}
                >
                  <strong>Manual Workload Lines ({workloads.length}/20)</strong>

                  <button
                    className="secondary-button"
                    onClick={addWorkload}
                    disabled={workloads.length >= 20}
                  >
                    + Add Workload
                  </button>
                </div>

                {workloads.map((item, index) => {
                  const availableModels = models.filter(
                    (model) => model.provider === item.provider
                  );

                  return (
                    <div
                      key={item.id}
                      style={{
                        border: '1px solid #34445a',
                        borderRadius: '12px',
                        padding: '18px',
                        marginBottom: '20px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '10px',
                          marginBottom: '18px',
                        }}
                      >
                        <h3 style={{ color: '#39dcb5' }}>
                          Workload {index + 1}
                        </h3>

                        <button
                          className="delete-button"
                          onClick={() => removeWorkload(item.id)}
                          disabled={workloads.length === 1}
                        >
                          Remove
                        </button>
                      </div>

                      <div className="form-group">
                        <label>AI Provider</label>
                        <select
                          value={item.provider}
                          onChange={(e) =>
                            updateWorkload(item.id, 'provider', e.target.value)
                          }
                        >
                          {providers.map((provider) => (
                            <option key={provider} value={provider}>
                              {provider}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label>AI Model</label>
                        <select
                          value={item.model}
                          onChange={(e) =>
                            updateWorkload(item.id, 'model', e.target.value)
                          }
                        >
                          {availableModels.map((model) => (
                            <option key={model.name} value={model.name}>
                              {model.name} — {model.tier}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label>Task Type</label>
                        <select
                          value={item.taskType}
                          onChange={(e) =>
                            updateWorkload(item.id, 'taskType', e.target.value)
                          }
                        >
                          {TASK_TYPES.map((task) => (
                            <option key={task} value={task}>
                              {task}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label>Quality Requirement</label>
                        <select
                          value={item.qualityRequirement}
                          onChange={(e) =>
                            updateWorkload(
                              item.id,
                              'qualityRequirement',
                              e.target.value
                            )
                          }
                        >
                          {QUALITY_OPTIONS.map((quality) => (
                            <option key={quality} value={quality}>
                              {quality}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label>Monthly Requests</label>
                        <input
                          type="number"
                          min="1"
                          value={item.requests}
                          onChange={(e) =>
                            updateWorkload(item.id, 'requests', e.target.value)
                          }
                          placeholder="Example: 10000"
                        />
                      </div>

                      <div className="form-group">
                        <label>Average Input Tokens per Request</label>
                        <input
                          type="number"
                          min="0"
                          value={item.inputTokens}
                          onChange={(e) =>
                            updateWorkload(
                              item.id,
                              'inputTokens',
                              e.target.value
                            )
                          }
                          placeholder="Example: 1000"
                        />
                      </div>

                      <div className="form-group">
                        <label>Average Output Tokens per Request</label>
                        <input
                          type="number"
                          min="0"
                          value={item.outputTokens}
                          onChange={(e) =>
                            updateWorkload(
                              item.id,
                              'outputTokens',
                              e.target.value
                            )
                          }
                          placeholder="Example: 500"
                        />
                      </div>

                      <div className="form-group">
                        <label>Repeated Prefix Percentage (0–100%)</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={item.repeatedPrefixPercent}
                          onChange={(e) =>
                            updateWorkload(
                              item.id,
                              'repeatedPrefixPercent',
                              e.target.value
                            )
                          }
                          placeholder="Example: 30"
                        />
                      </div>

                      <div className="form-group">
                        <label>Batch-Eligible Traffic Percentage (0–100%)</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={item.batchEligiblePercent}
                          onChange={(e) =>
                            updateWorkload(
                              item.id,
                              'batchEligiblePercent',
                              e.target.value
                            )
                          }
                          placeholder="Example: 20"
                        />
                      </div>
                    </div>
                  );
                })}

                <div className="analytics-box" style={{ marginTop: '15px' }}>
                  <h3 className="analytics-heading">Workload Overview</h3>
                  <p>Number of workload lines: {workloads.length}</p>
                  <p>
                    Combined monthly requests: {totalRequests.toLocaleString()}
                  </p>
                </div>

                <div className="analytics-box">
                  <h3 className="analytics-heading">
                    Optional Optimization Simulation
                  </h3>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                      cursor: 'pointer',
                      lineHeight: 1.7,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={simulateCommittedCapacity}
                      onChange={(e) => {
                        setSimulateCommittedCapacity(e.target.checked);
                        setResult(null);
                        setError('');
                      }}
                      style={{
                        width: '20px',
                        height: '20px',
                        marginTop: '4px',
                        flexShrink: 0,
                        accentColor: '#39dcb5',
                      }}
                    />

                    <span>
                      <strong>Simulate committed-capacity discount</strong>
                      <br />
                      Include an illustrative 20% discount on the remaining
                      spend. This is a simulation, not a provider quote.
                    </span>
                  </label>

                  <p
                    style={{
                      fontSize: '14px',
                      color: '#aab7c9',
                      marginTop: '15px',
                    }}
                  >
                    Disabled by default. Enable it only to compare a
                    hypothetical committed-capacity scenario.
                  </p>
                </div>

                {error && <p className="error-message">{error}</p>}

                <button
                  className="primary-button calculate-button"
                  onClick={calculateCost}
                  disabled={isCalculating || modelsLoading}
                >
                  {isCalculating
                    ? 'Calculating...'
                    : 'Calculate Total AI Cost'}
                </button>
              </>
            )}

            {result && (
              <>
                <div className="result-box">
                  <h3>Cost Summary</h3>
                  <p>Workloads: {result.summary.workloadCount}</p>
                  <p>
                    Input Cost: {formatCurrency(result.summary.inputCost)}
                  </p>
                  <p>
                    Output Cost: {formatCurrency(result.summary.outputCost)}
                  </p>
                  <h2>
                    Baseline Monthly:{' '}
                    {formatCurrency(result.summary.monthlyCost)}
                  </h2>
                  <h3>
                    Baseline Yearly: {formatCurrency(result.summary.yearlyCost)}
                  </h3>

                  <button
                    className="primary-button"
                    onClick={scrollToAnalysis}
                  >
                    View Detailed Analysis
                  </button>
                </div>

                {notice && (
                  <p
                    style={{
                      marginTop: '15px',
                      lineHeight: 1.7,
                      color: '#39dcb5',
                    }}
                  >
                    {notice}
                  </p>
                )}

                <section className="analytics-section" id="cost-analysis">
                  <h2>Your Cost Analysis</h2>

                  <div className="analytics-cards">
                    <div className="analytics-card">
                      <p>Baseline Monthly Cost</p>
                      <h3>{formatCurrency(result.summary.monthlyCost)}</h3>
                    </div>

                    <div className="analytics-card">
                      <p>Baseline Yearly Cost</p>
                      <h3>{formatCurrency(result.summary.yearlyCost)}</h3>
                    </div>

                    <div className="analytics-card">
                      <p>Input Cost</p>
                      <h3>{formatCurrency(result.summary.inputCost)}</h3>
                    </div>

                    <div className="analytics-card">
                      <p>Output Cost</p>
                      <h3>{formatCurrency(result.summary.outputCost)}</h3>
                    </div>
                  </div>

                  <div className="analytics-box">
                    <h3 className="analytics-heading">
                      Optimization Results
                    </h3>

                    <div className="analytics-cards">
                      <div className="analytics-card">
                        <p>Optimized Monthly Cost</p>
                        <h3>
                          {formatCurrency(result.summary.optimizedMonthlyCost)}
                        </h3>
                      </div>

                      <div className="analytics-card">
                        <p>Optimized Yearly Cost</p>
                        <h3>
                          {formatCurrency(result.summary.optimizedYearlyCost)}
                        </h3>
                      </div>

                      <div className="analytics-card">
                        <p>Estimated Monthly Savings</p>
                        <h3>
                          {formatCurrency(result.summary.monthlySavings)}
                        </h3>
                      </div>

                      <div className="analytics-card">
                        <p>Estimated Annual Savings</p>
                        <h3>
                          {formatCurrency(result.summary.annualSavings)}
                        </h3>
                      </div>
                    </div>

                    <h3 style={{ color: '#39dcb5', marginTop: '20px' }}>
                      Estimated Savings Percentage
                    </h3>
                    <h2 style={{ color: '#39dcb5' }}>
                      {Number(result.summary.savingsPercentage || 0).toFixed(2)}%
                    </h2>

                    <p style={{ marginTop: '10px' }}>
                      This is an illustrative optimization estimate, not a
                      guaranteed reduction in your actual provider bill.
                    </p>
                  </div>

                  {savings && (
                    <div className="analytics-box">
                      <h3 className="analytics-heading">
                        Savings Contribution Breakdown
                      </h3>

                      {[
                        ['Model Downgrade', savings.modelDowngrade],
                        ['Prompt Caching', savings.promptCaching],
                        ['Batch Processing', savings.batchProcessing],
                        ['Traffic Routing', savings.trafficRouting],
                        ['Committed Capacity', savings.committedCapacity],
                      ].map(([label, amount]) => (
                        <div
                          key={String(label)}
                          className="chart-item"
                          style={{ marginBottom: '18px' }}
                        >
                          <div className="chart-label">
                            <span>{label}</span>
                            <strong>{formatCurrency(Number(amount))}</strong>
                          </div>

                          <div className="chart-track">
                            <div
                              className="chart-bar"
                              style={{
                                width: `${
                                  result.summary.monthlySavings
                                    ? (Number(amount) /
                                        result.summary.monthlySavings) *
                                      100
                                    : 0
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="analytics-box">
                    <h3 className="analytics-heading">
                      Workload Optimization Breakdown
                    </h3>

                    {result.lineResults.map((line, index) => {
                      const workload = workloads[index];
                      const optimized = result.optimizationResults?.[index];

                      return (
                        <div
                          key={workload?.id ?? index}
                          style={{
                            padding: '18px 0',
                            borderBottom: '1px solid #34445a',
                          }}
                        >
                          <h3 style={{ color: '#39dcb5', marginBottom: '12px' }}>
                            Workload {index + 1}:{' '}
                            {line.model || workload?.model}
                          </h3>

                          <p>Provider: {line.provider || workload?.provider}</p>
                          <p>Task: {workload?.taskType}</p>
                          <p>
                            Quality requirement: {workload?.qualityRequirement}
                          </p>
                          <p>
                            Monthly requests:{' '}
                            {Number(workload?.requests || 0).toLocaleString()}
                          </p>
                          <p>Input cost: {formatCurrency(line.inputCost)}</p>
                          <p>Output cost: {formatCurrency(line.outputCost)}</p>
                          <p>
                            Baseline monthly cost:{' '}
                            {formatCurrency(line.monthlyCost)}
                          </p>

                          {optimized && (
                            <div style={{ marginTop: '14px' }}>
                              <h4 style={{ color: '#39dcb5' }}>
                                Optimization Recommendation
                              </h4>

                              <p>Original model: {optimized.originalModel}</p>
                              <p>
                                Recommended model: {optimized.recommendedModel}
                              </p>
                              {optimized.recommendedProvider && (
                                <p>
                                  Recommended provider:{' '}
                                  {optimized.recommendedProvider}
                                </p>
                              )}
                              <p>Model tier: {optimized.tier}</p>

                              {optimized.routingModel && (
                                <p>
                                  Routing alternative: {optimized.routingModel}
                                  {optimized.routingProvider
                                    ? ` (${optimized.routingProvider})`
                                    : ''}
                                </p>
                              )}

                              <p>
                                Model downgrade savings:{' '}
                                {formatCurrency(optimized.modelSavings)}
                              </p>
                              <p>
                                Prompt caching savings:{' '}
                                {formatCurrency(optimized.cachingSavings)}
                              </p>
                              <p>
                                Batch processing savings:{' '}
                                {formatCurrency(optimized.batchSavings)}
                              </p>
                              <p>
                                Traffic routing savings:{' '}
                                {formatCurrency(optimized.routingSavings)}
                              </p>
                              <p>
                                Committed capacity savings:{' '}
                                {formatCurrency(optimized.capacitySavings)}
                              </p>

                              <p style={{ marginTop: '10px' }}>
                                Optimized monthly cost:{' '}
                                <strong style={{ color: '#39dcb5' }}>
                                  {formatCurrency(optimized.optimizedMonthlyCost)}
                                </strong>
                              </p>

                              <p>
                                Estimated monthly savings:{' '}
                                <strong style={{ color: '#39dcb5' }}>
                                  {formatCurrency(optimized.monthlySavings)}
                                </strong>
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="analytics-box">
                    <h3 className="analytics-heading">
                      Model Cost Comparison
                    </h3>
                    <p>
                      Estimated baseline costs for models in the same provider
                      catalogue. This is a price comparison, not a quality
                      benchmark.
                    </p>

                    {workloads.map((workload, index) => {
                      const comparison = comparisonForLine(workload);

                      return (
                        <div key={workload.id} style={{ marginBottom: '25px' }}>
                          <h3
                            style={{
                              color: '#39dcb5',
                              marginBottom: '15px',
                            }}
                          >
                            Workload {index + 1} — {workload.provider}
                          </h3>

                          {comparison.map((item) => {
                            const maxCost = Math.max(
                              ...comparison.map((entry) => entry.total),
                              0.000001
                            );

                            return (
                              <div className="chart-item" key={item.name}>
                                <div className="chart-label">
                                  <span>
                                    {item.name} ({item.tier})
                                  </span>
                                  <span>{formatCurrency(item.total)}</span>
                                </div>

                                <div className="chart-track">
                                  <div
                                    className="chart-bar"
                                    style={{
                                      width: `${(item.total / maxCost) * 100}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  {result.optimizationAssumptions && (
                    <div className="analytics-box">
                      <h3 className="analytics-heading">
                        Optimization Assumptions
                      </h3>

                      <p>
                        Prompt caching:{' '}
                        {result.optimizationAssumptions.cacheDiscount}
                      </p>
                      <p>
                        Batch processing:{' '}
                        {result.optimizationAssumptions.batchDiscount}
                      </p>
                      <p>
                        Traffic routing:{' '}
                        {result.optimizationAssumptions.routingShare}
                      </p>
                      <p>
                        Committed capacity:{' '}
                        {result.optimizationAssumptions.committedCapacity}
                      </p>

                      <h4 style={{ marginTop: '15px', color: '#39dcb5' }}>
                        Calculation Order
                      </h4>

                      <ol style={{ paddingLeft: '22px', lineHeight: 1.8 }}>
                        {result.optimizationAssumptions.order.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>

                      <p style={{ marginTop: '12px' }}>
                        {result.optimizationAssumptions.note}
                      </p>
                    </div>
                  )}

                  <div className="analytics-box">
                    <h3 className="analytics-heading">Smart Cost Analysis</h3>

                    <p>
                      Generate observations about your workload configuration
                      and optimization estimates.
                    </p>

                    <button
                      className="primary-button"
                      onClick={generateInsights}
                      disabled={isAnalyzing}
                    >
                      {isAnalyzing ? 'Generating...' : 'Generate Cost Insights'}
                    </button>

                    {aiAnalysis && (
                      <div
                        className="ai-analysis-result"
                        style={{ whiteSpace: 'pre-line' }}
                      >
                        {aiAnalysis}
                      </div>
                    )}
                  </div>

                  <div className="export-actions">
                    <button className="primary-button" onClick={generatePDF}>
                      Download PDF Report
                    </button>
                  </div>

                  <p
                    style={{
                      fontSize: '12px',
                      lineHeight: 1.7,
                      marginTop: '15px',
                    }}
                  >
                    Pricing and optimization discounts are provisional
                    illustrative estimates. Actual caching, batch, routing,
                    and committed-capacity eligibility and discounts vary by
                    provider, model, and contract. Validate model quality
                    before switching.
                  </p>
                </section>
              </>
            )}
          </div>
        </div>
      )}

      <footer className="footer">
        <p>
          © {new Date().getFullYear()} TokenWise. Built for smarter AI cost
          management.
        </p>
        <p>
          Pricing and optimization estimates are provisional illustrative
          values. Verify official provider pricing before relying on estimates.
        </p>
      </footer>
    </div>
  );
}

export default App;
