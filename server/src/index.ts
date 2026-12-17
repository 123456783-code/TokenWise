
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";
import fs from "node:fs";
import path from "node:path";

dotenv.config({ path: "server/.env" });

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

const AI_MODEL = "gpt-4o-mini";
const AI_DAILY_LIMIT_USD = 5;
const AI_RESERVATION_USD = 0.005;
const AI_INPUT_PRICE_PER_MILLION = 0.15;
const AI_OUTPUT_PRICE_PER_MILLION = 0.6;
const AI_USAGE_FILE = path.join(process.cwd(), "server", "data", "ai-usage.json");

type AIUsageLedger = {
  date: string;
  spent: number;
  reservations: Record<string, number>;
};

function utcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function readAIUsage(): AIUsageLedger {
  try {
    const parsed = JSON.parse(fs.readFileSync(AI_USAGE_FILE, "utf8")) as AIUsageLedger;
    if (
      parsed.date === utcDate() &&
      typeof parsed.spent === "number" &&
      parsed.spent >= 0 &&
      parsed.reservations &&
      typeof parsed.reservations === "object"
    ) {
      return parsed;
    }
  } catch {
    // A missing ledger is a fresh daily ledger.
  }

  return { date: utcDate(), spent: 0, reservations: {} };
}

function writeAIUsage(ledger: AIUsageLedger): void {
  fs.mkdirSync(path.dirname(AI_USAGE_FILE), { recursive: true });
  const temporaryFile = `${AI_USAGE_FILE}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(ledger, null, 2), "utf8");
  fs.renameSync(temporaryFile, AI_USAGE_FILE);
}

function reservedAIUsage(ledger: AIUsageLedger): number {
  return Object.values(ledger.reservations).reduce((total, value) => total + value, 0);
}

function reserveAIUsage(): string | null {
  const ledger = readAIUsage();
  if (ledger.spent + reservedAIUsage(ledger) + AI_RESERVATION_USD > AI_DAILY_LIMIT_USD) {
    return null;
  }

  const reservationId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  ledger.reservations[reservationId] = AI_RESERVATION_USD;
  writeAIUsage(ledger);
  return reservationId;
}

function settleAIUsage(reservationId: string, actualCost: number): void {
  const ledger = readAIUsage();
  if (!(reservationId in ledger.reservations)) return;

  delete ledger.reservations[reservationId];
  ledger.spent = round(ledger.spent + Math.max(0, actualCost), 8);
  writeAIUsage(ledger);
}

function getAIUsageSummary() {
  const ledger = readAIUsage();
  const reserved = reservedAIUsage(ledger);
  return {
    spent: round(ledger.spent, 6),
    reserved: round(reserved, 6),
    limit: AI_DAILY_LIMIT_USD,
    remaining: round(Math.max(0, AI_DAILY_LIMIT_USD - ledger.spent - reserved), 6),
    date: ledger.date,
  };
}

function estimateOpenAICost(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * AI_INPUT_PRICE_PER_MILLION +
    (outputTokens / 1_000_000) * AI_OUTPUT_PRICE_PER_MILLION
  );
}

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json({ limit: "20kb" }));

type Pricing = {
  input: number;
  output: number;
};

type ModelDetails = {
  provider: string;
  pricing: Pricing;
  tier: string;
};

type Workload = {
  id: string;
  provider: string;
  model: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  taskType: string;
  qualityRequirement: string;
  repeatedPrefixPercent: number;
  batchEligiblePercent: number;
};

type OptimizationOptions = {
  simulateCommittedCapacity?: boolean;
};

const modelCatalog: Record<string, ModelDetails> = {
  "GPT-4o": {
    provider: "OpenAI",
    pricing: { input: 2.5, output: 10 },
    tier: "Flagship",
  },
  "GPT-4o mini": {
    provider: "OpenAI",
    pricing: { input: 0.15, output: 0.6 },
    tier: "Mid-tier",
  },
  o3: {
    provider: "OpenAI",
    pricing: { input: 2, output: 8 },
    tier: "Mid-tier",
  },
  "Claude Opus": {
    provider: "Anthropic",
    pricing: { input: 15, output: 75 },
    tier: "Flagship",
  },
  "Claude Sonnet": {
    provider: "Anthropic",
    pricing: { input: 3, output: 15 },
    tier: "Mid-tier",
  },
  "Claude Haiku": {
    provider: "Anthropic",
    pricing: { input: 0.8, output: 4 },
    tier: "Small",
  },
  "Gemini Pro": {
    provider: "Google",
    pricing: { input: 1.25, output: 10 },
    tier: "Flagship",
  },
  "Gemini Flash": {
    provider: "Google",
    pricing: { input: 0.3, output: 2.5 },
    tier: "Mid-tier",
  },
  "Gemini Flash Lite": {
    provider: "Google",
    pricing: { input: 0.1, output: 0.4 },
    tier: "Small",
  },
  "Mistral Large": {
    provider: "Mistral",
    pricing: { input: 2, output: 6 },
    tier: "Flagship",
  },
  "Mistral Medium": {
    provider: "Mistral",
    pricing: { input: 0.4, output: 2 },
    tier: "Mid-tier",
  },
  "Mistral Small": {
    provider: "Mistral",
    pricing: { input: 0.1, output: 0.3 },
    tier: "Small",
  },
  "DeepSeek Reasoner": {
    provider: "DeepSeek",
    pricing: { input: 0.55, output: 2.19 },
    tier: "Flagship",
  },
  "DeepSeek Chat": {
    provider: "DeepSeek",
    pricing: { input: 0.27, output: 1.1 },
    tier: "Mid-tier",
  },
  "DeepSeek Coder": {
    provider: "DeepSeek",
    pricing: { input: 0.14, output: 0.28 },
    tier: "Small",
  },
  "Llama 3.3 70B": {
    provider: "Groq",
    pricing: { input: 0.59, output: 0.79 },
    tier: "Flagship",
  },
  "Llama 3.1 70B": {
    provider: "Groq",
    pricing: { input: 0.59, output: 0.79 },
    tier: "Mid-tier",
  },
  "Llama 3.1 8B": {
    provider: "Groq",
    pricing: { input: 0.05, output: 0.08 },
    tier: "Small",
  },
};

const taskTypes = [
  "Chat",
  "Classification / Extraction",
  "Summarisation",
  "Code Generation",
  "RAG / Q&A",
  "Agentic / Multi-step",
];

const qualityRequirements = [
  "Must stay frontier",
  "Good enough is fine",
  "Cheapest that works",
];

const OPTIMIZATION = {
  routingShare: 0.2,
  capacityDiscount: 0.2,
  cacheDiscount: 0.5,
  batchDiscount: 0.5,
};

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 30;

const rateLimitStore = new Map<
  string,
  { count: number; resetAt: number }
>();

function isValidNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function round(value: number, decimals = 4): number {
  return Number(value.toFixed(decimals));
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const existing = rateLimitStore.get(ip);

  if (!existing || now >= existing.resetAt) {
    rateLimitStore.set(ip, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return true;
  }

  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }

  existing.count += 1;
  return true;
}

function getClientIP(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function calculateCost(
  workload: Workload,
  modelName: string
): { inputCost: number; outputCost: number; totalCost: number } {
  const model = modelCatalog[modelName];

  const inputCost =
    (workload.inputTokens / 1_000_000) *
    model.pricing.input *
    workload.requests;

  const outputCost =
    (workload.outputTokens / 1_000_000) *
    model.pricing.output *
    workload.requests;

  return {
    inputCost,
    outputCost,
    totalCost: inputCost + outputCost,
  };
}

function validateWorkload(workload: Workload): string | null {
  if (!workload || typeof workload !== "object") {
    return "Invalid workload entry.";
  }

  if (typeof workload.id !== "string" || workload.id.length > 100) {
    return "Each workload must have a valid ID.";
  }

  if (typeof workload.provider !== "string") {
    return "Please provide a valid provider.";
  }

  if (
    typeof workload.model !== "string" ||
    !modelCatalog[workload.model]
  ) {
    return `Unknown model: ${workload.model}`;
  }

  if (modelCatalog[workload.model].provider !== workload.provider) {
    return `The selected model does not belong to ${workload.provider}.`;
  }

  if (
    !isValidNumber(workload.requests) ||
    !isValidNumber(workload.inputTokens) ||
    !isValidNumber(workload.outputTokens) ||
    !isValidNumber(workload.repeatedPrefixPercent) ||
    !isValidNumber(workload.batchEligiblePercent)
  ) {
    return "Workload values must be valid numbers.";
  }

  if (
    workload.requests <= 0 ||
    workload.requests > 1_000_000_000 ||
    workload.inputTokens < 0 ||
    workload.outputTokens < 0 ||
    workload.inputTokens > 100_000_000 ||
    workload.outputTokens > 100_000_000
  ) {
    return "Requests and token counts are outside the accepted range.";
  }

  if (
    workload.repeatedPrefixPercent < 0 ||
    workload.repeatedPrefixPercent > 100 ||
    workload.batchEligiblePercent < 0 ||
    workload.batchEligiblePercent > 100
  ) {
    return "Percentage values must be between 0 and 100.";
  }

  if (!taskTypes.includes(workload.taskType)) {
    return "Please select a valid task type.";
  }

  if (!qualityRequirements.includes(workload.qualityRequirement)) {
    return "Please select a valid quality requirement.";
  }

  return null;
}

function getAllowedTiers(qualityRequirement: string): string[] {
  if (qualityRequirement === "Must stay frontier") {
    return ["Flagship"];
  }

  if (qualityRequirement === "Good enough is fine") {
    return ["Flagship", "Mid-tier"];
  }

  return ["Flagship", "Mid-tier", "Small"];
}

function getDowngradeModel(workload: Workload): string {
  const allowedTiers = getAllowedTiers(workload.qualityRequirement);
  const currentTier = modelCatalog[workload.model].tier;

  if (!allowedTiers.includes(currentTier)) {
    return workload.model;
  }

  const originalCost = calculateCost(workload, workload.model).totalCost;

  const candidates = Object.entries(modelCatalog)
    .filter(
      ([name, details]) =>
        name !== workload.model &&
        details.provider === workload.provider &&
        allowedTiers.includes(details.tier)
    )
    .map(([name]) => ({
      name,
      cost: calculateCost(workload, name).totalCost,
    }))
    .filter((candidate) => candidate.cost < originalCost)
    .sort((a, b) => a.cost - b.cost);

  return candidates.length > 0 ? candidates[0].name : workload.model;
}

function getRoutingModel(
  workload: Workload,
  selectedModel: string
): string | null {
  const selectedDetails = modelCatalog[selectedModel];
  const selectedCost = calculateCost(workload, selectedModel).totalCost;
  const allowedTiers = getAllowedTiers(workload.qualityRequirement);

  const candidates = Object.entries(modelCatalog)
    .filter(
      ([name, details]) =>
        name !== selectedModel &&
        details.provider !== selectedDetails.provider &&
        details.tier === selectedDetails.tier &&
        allowedTiers.includes(details.tier)
    )
    .map(([name]) => ({
      name,
      cost: calculateCost(workload, name).totalCost,
    }))
    .filter((candidate) => candidate.cost < selectedCost)
    .sort((a, b) => a.cost - b.cost);

  return candidates.length > 0 ? candidates[0].name : null;
}

function optimizeWorkload(
  workload: Workload,
  options: OptimizationOptions = {}
) {
  const original = calculateCost(workload, workload.model);

  const recommendedModel = getDowngradeModel(workload);
  const downgraded = calculateCost(workload, recommendedModel);

  const modelSavings = Math.max(
    0,
    original.totalCost - downgraded.totalCost
  );

  let remainingCost = downgraded.totalCost;

  const cachingSavings = 0;
  const batchSavings = 0;

  const routingModel = getRoutingModel(workload, recommendedModel);

  let routingSavings = 0;

  if (routingModel && downgraded.totalCost > 0) {
    const alternativeCost = calculateCost(
      workload,
      routingModel
    ).totalCost;

    const priceDifference = Math.max(
      0,
      downgraded.totalCost - alternativeCost
    );

    const percentageDifference =
      priceDifference / downgraded.totalCost;

    routingSavings =
      remainingCost *
      percentageDifference *
      OPTIMIZATION.routingShare;

    routingSavings = Math.min(remainingCost, routingSavings);
  }

  remainingCost = Math.max(0, remainingCost - routingSavings);

  const committedCapacityEnabled =
    options.simulateCommittedCapacity === true;

  const capacitySavings = committedCapacityEnabled
    ? remainingCost * OPTIMIZATION.capacityDiscount
    : 0;

  const optimizedCost = Math.max(0, remainingCost - capacitySavings);

  const totalSavings = Math.max(
    0,
    original.totalCost - optimizedCost
  );

  return {
    id: workload.id,
    provider: workload.provider,
    originalModel: workload.model,
    recommendedModel,
    recommendedProvider: modelCatalog[recommendedModel].provider,
    routingModel,
    routingProvider: routingModel
      ? modelCatalog[routingModel].provider
      : null,
    tier: modelCatalog[recommendedModel].tier,
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    requests: workload.requests,
    inputTokens: workload.inputTokens,
    outputTokens: workload.outputTokens,
    repeatedPrefixPercent: workload.repeatedPrefixPercent,
    batchEligiblePercent: workload.batchEligiblePercent,
    inputCost: round(original.inputCost, 6),
    outputCost: round(original.outputCost, 6),
    monthlyCost: round(original.totalCost, 6),
    yearlyCost: round(original.totalCost * 12, 6),
    modelSavings: round(modelSavings, 6),
    cachingSavings: round(cachingSavings, 6),
    batchSavings: round(batchSavings, 6),
    routingSavings: round(routingSavings, 6),
    capacitySavings: round(capacitySavings, 6),
    optimizedMonthlyCost: round(optimizedCost, 6),
    optimizedYearlyCost: round(optimizedCost * 12, 6),
    monthlySavings: round(totalSavings, 6),
    annualSavings: round(totalSavings * 12, 6),
    optimizationDetails: {
      modelDowngrade: recommendedModel !== workload.model,
      cachingApplied: false,
      batchApplied: false,
      routingApplied: routingSavings > 0,
      committedCapacityApplied: committedCapacityEnabled,
    },
  };
}

function calculateWorkload(workload: Workload) {
  const pricing = modelCatalog[workload.model].pricing;

  const inputCost =
    (workload.inputTokens / 1_000_000) *
    pricing.input *
    workload.requests;

  const outputCost =
    (workload.outputTokens / 1_000_000) *
    pricing.output *
    workload.requests;

  const monthlyCost = inputCost + outputCost;

  return {
    id: workload.id,
    provider: workload.provider,
    model: workload.model,
    tier: modelCatalog[workload.model].tier,
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    requests: workload.requests,
    inputTokens: workload.inputTokens,
    outputTokens: workload.outputTokens,
    repeatedPrefixPercent: workload.repeatedPrefixPercent,
    batchEligiblePercent: workload.batchEligiblePercent,
    inputCost: round(inputCost, 6),
    outputCost: round(outputCost, 6),
    monthlyCost: round(monthlyCost, 6),
    yearlyCost: round(monthlyCost * 12, 6),
  };
}

// --------------------------------------------------
// FREE NATURAL-LANGUAGE WORKLOAD PARSER
// --------------------------------------------------

function extractNumber(
  text: string,
  patterns: RegExp[]
): number | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);

    if (match?.[1]) {
      const value = Number(match[1].replace(/,/g, ""));

      if (Number.isFinite(value)) {
        return value;
      }
    }
  }

  return null;
}

function detectModel(text: string): string | null {
  const normalized = text.toLowerCase();

  const modelPatterns: [RegExp, string][] = [
    [/gpt[\s-]*4o[\s-]*mini/i, "GPT-4o mini"],
    [/gpt[\s-]*4o/i, "GPT-4o"],
    [/\bo3\b/i, "o3"],
    [/claude\s*opus/i, "Claude Opus"],
    [/claude\s*sonnet/i, "Claude Sonnet"],
    [/claude\s*haiku/i, "Claude Haiku"],
    [/gemini\s*flash\s*lite/i, "Gemini Flash Lite"],
    [/gemini\s*flash/i, "Gemini Flash"],
    [/gemini\s*pro/i, "Gemini Pro"],
    [/mistral\s*large/i, "Mistral Large"],
    [/mistral\s*medium/i, "Mistral Medium"],
    [/mistral\s*small/i, "Mistral Small"],
    [/deepseek\s*reasoner/i, "DeepSeek Reasoner"],
    [/deepseek\s*chat/i, "DeepSeek Chat"],
    [/deepseek\s*coder/i, "DeepSeek Coder"],
    [/llama\s*3\.3\s*70b/i, "Llama 3.3 70B"],
    [/llama\s*3\.1\s*70b/i, "Llama 3.1 70B"],
    [/llama\s*3\.1\s*8b/i, "Llama 3.1 8B"],
  ];

  for (const [pattern, model] of modelPatterns) {
    if (pattern.test(normalized)) {
      return model;
    }
  }

  return null;
}

function detectProvider(text: string): string | null {
  const normalized = text.toLowerCase();

  const providers = [
    { pattern: /\bopenai\b/i, name: "OpenAI" },
    { pattern: /\banthropic\b/i, name: "Anthropic" },
    { pattern: /\bgoogle\b|\bgemini\b/i, name: "Google" },
    { pattern: /\bmistral\b/i, name: "Mistral" },
    { pattern: /\bdeepseek\b/i, name: "DeepSeek" },
    { pattern: /\bgroq\b|\bllama\b/i, name: "Groq" },
  ];

  for (const provider of providers) {
    if (provider.pattern.test(normalized)) {
      return provider.name;
    }
  }

  return null;
}

function detectTaskType(text: string): string {
  const normalized = text.toLowerCase();

  if (/classification|classify|categorize|extract|extraction/.test(normalized)) {
    return "Classification / Extraction";
  }

  if (/summari[sz]|summary|summarisation/.test(normalized)) {
    return "Summarisation";
  }

  if (/code generation|coding|write code|generate code|programming/.test(normalized)) {
    return "Code Generation";
  }

  if (/\brag\b|question answering|knowledge base|document question/.test(normalized)) {
    return "RAG / Q&A";
  }

  if (/agentic|multi.step|multiple tools|autonomous agent/.test(normalized)) {
    return "Agentic / Multi-step";
  }

  return "Chat";
}

function detectQuality(text: string): string {
  const normalized = text.toLowerCase();

  if (/must stay frontier|frontier quality|highest quality|best quality/.test(normalized)) {
    return "Must stay frontier";
  }

  if (/cheapest|lowest cost|minimum cost|budget friendly/.test(normalized)) {
    return "Cheapest that works";
  }

  return "Good enough is fine";
}


function parseWorkloadDescription(description: string): {
  workload: Workload;
  inferredFields: string[];
} {
  const text = description.toLowerCase();
  const inferredFields: string[] = [];

  const requests = extractNumber(text, [
    /([\d,.]+)\s*(?:million|m)\s*(?:monthly\s*)?(?:requests|reqs|calls)/i,
    /([\d,.]+)\s*(?:thousand|k)\s*(?:monthly\s*)?(?:requests|reqs|calls)/i,
    /([\d,]+)\s*(?:monthly\s*)?(?:requests|reqs|calls)/i,
    /(?:requests|reqs|calls)\s*(?:per month|monthly)?\s*(?:of|:)?\s*([\d,]+)/i,
  ]);

  const inputTokens = extractNumber(text, [
    /([\d,]+)\s*(?:average\s*)?input\s*tokens/i,
    /input\s*tokens\s*(?:of|:|are|around|approximately)?\s*([\d,]+)/i,
    /([\d,]+)\s*tokens\s*(?:of\s*)?input/i,
  ]);

  const outputTokens = extractNumber(text, [
    /([\d,]+)\s*(?:average\s*)?output\s*tokens/i,
    /output\s*tokens\s*(?:of|:|are|around|approximately)?\s*([\d,]+)/i,
    /([\d,]+)\s*tokens\s*(?:of\s*)?output/i,
  ]);

  const model = detectModel(description);
  let provider = detectProvider(description);

  if (model) {
    provider = modelCatalog[model].provider;
  }

  if (!model) inferredFields.push("model");
  if (!provider) inferredFields.push("provider");
  if (requests === null) inferredFields.push("requests");
  if (inputTokens === null) inferredFields.push("inputTokens");
  if (outputTokens === null) inferredFields.push("outputTokens");

  const repeatedPrefixPercent = extractNumber(text, [
    /([\d.]+)\s*%\s*(?:of\s+)?(?:prompts?\s+)?(?:have\s+)?(?:repeated\s*)?(?:prefix(?:es)?|prompt\s+reuse)/i,
    /([\d.]+)\s*percent\s*(?:of\s+)?(?:prompts?\s+)?(?:have\s+)?(?:repeated\s*)?(?:prefix(?:es)?|prompt\s+reuse)/i,
    /(?:repeated\s*prefix(?:es)?|prefix\s*reuse)\s*(?:of|:|is|around)?\s*([\d.]+)\s*%?/i,
  ]);

  const batchEligiblePercent = extractNumber(text, [
    /([\d.]+)\s*%\s*(?:of\s+)?(?:requests?\s+)?(?:are\s+)?(?:batch\s*eligible|eligible\s+for\s+batch)/i,
    /([\d.]+)\s*percent\s*(?:of\s+)?(?:requests?\s+)?(?:are\s+)?(?:batch\s*eligible|eligible\s+for\s+batch)/i,
    /(?:batch\s*eligible|batch\s*processing)\s*(?:of|:|is|around)?\s*([\d.]+)\s*%?/i,
  ]);

  if (repeatedPrefixPercent === null) {
    inferredFields.push("repeatedPrefixPercent");
  }

  if (batchEligiblePercent === null) {
    inferredFields.push("batchEligiblePercent");
  }

  if (!/frontier|highest quality|best quality|cheapest|lowest cost|budget friendly/.test(text)) {
    inferredFields.push("qualityRequirement");
  }

  const workload: Workload = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    provider: provider ?? "OpenAI",
    model: model ?? "GPT-4o",
    requests: requests ?? 10000,
    inputTokens: inputTokens ?? 1000,
    outputTokens: outputTokens ?? 500,
    taskType: detectTaskType(description),
    qualityRequirement: detectQuality(description),
    repeatedPrefixPercent: repeatedPrefixPercent ?? 0,
    batchEligiblePercent: batchEligiblePercent ?? 0,
  };

  if (!/classification|classify|categorize|extract|extraction|summari[sz]|summary|code generation|coding|write code|generate code|programming|\brag\b|question answering|knowledge base|document question|agentic|multi.step|multiple tools|autonomous agent/i.test(description)) {
    inferredFields.push("taskType");
  }

  return {
    workload,
    inferredFields: [...new Set(inferredFields)],
  };
}


// --------------------------------------------------
// HEALTH CHECKS
// --------------------------------------------------

app.get("/", (_req, res) => {
  res.send("TokenWise Backend is Running!");
});

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    message: "TokenWise API is working!",
    aiMode: openai
      ? `OpenAI ${AI_MODEL} with local fallback`
      : "Free local rule-based processing (API key not configured)",
  });
});

app.get("/api/ai-usage", (_req, res) => {
  res.json({
    success: true,
    mode: openai ? "openai-with-local-fallback" : "local",
    message: openai
      ? `Natural-language intake can use ${AI_MODEL}; local fallback is available.`
      : "TokenWise uses local rule-based processing because OPENAI_API_KEY is not configured.",
    usage: openai
      ? getAIUsageSummary()
      : { spent: 0, reserved: 0, limit: 0, remaining: 0, date: utcDate() },
    rateLimit: {
      requests: RATE_LIMIT_MAX_REQUESTS,
      windowMinutes: RATE_LIMIT_WINDOW_MS / 60000,
    },
  });
});

// --------------------------------------------------
// MODEL CATALOGUE
// --------------------------------------------------

app.get("/api/models", (_req, res) => {
  const models = Object.entries(modelCatalog).map(([name, details]) => ({
    name,
    provider: details.provider,
    tier: details.tier,
    inputPricePerMillion: details.pricing.input,
    outputPricePerMillion: details.pricing.output,
  }));

  res.json({
    success: true,
    models,
    providers: ["OpenAI", "Anthropic", "Google", "Mistral", "DeepSeek", "Groq"],
    taskTypes,
    qualityRequirements,
    pricingNotice:
      "Prices and model tiers are provisional illustrative demo values. Verify official provider pricing and model capabilities before relying on estimates.",
  });
});

// --------------------------------------------------
// SINGLE-WORKLOAD CALCULATION
// --------------------------------------------------

app.post("/api/calculate", (req, res) => {
  const { model, inputTokens, outputTokens, monthlyRequests } = req.body ?? {};

  if (
    typeof model !== "string" ||
    !modelCatalog[model] ||
    !isValidNumber(inputTokens) ||
    !isValidNumber(outputTokens) ||
    !isValidNumber(monthlyRequests) ||
    inputTokens < 0 ||
    outputTokens < 0 ||
    monthlyRequests <= 0
  ) {
    return res.status(400).json({
      success: false,
      message: "Please provide valid model and token values.",
    });
  }

  const pricing = modelCatalog[model].pricing;

  const inputCost =
    (inputTokens / 1_000_000) * pricing.input * monthlyRequests;

  const outputCost =
    (outputTokens / 1_000_000) * pricing.output * monthlyRequests;

  const monthlyCost = inputCost + outputCost;

  return res.json({
    success: true,
    model,
    inputCost: round(inputCost),
    outputCost: round(outputCost),
    monthlyCost: round(monthlyCost),
    yearlyCost: round(monthlyCost * 12),
    currency: "USD",
  });
});

// --------------------------------------------------
// MULTI-WORKLOAD CALCULATION AND OPTIMIZATION
// --------------------------------------------------

app.post("/api/calculate-workloads", (req, res) => {
  const workloads = req.body?.workloads;
  const options: OptimizationOptions =
    req.body?.optimizationOptions ?? {};

  if (
    !Array.isArray(workloads) ||
    workloads.length === 0 ||
    workloads.length > 20
  ) {
    return res.status(400).json({
      success: false,
      message: "Provide between 1 and 20 workload entries.",
    });
  }

  if (
    typeof options !== "object" ||
    options === null ||
    (options.simulateCommittedCapacity !== undefined &&
      typeof options.simulateCommittedCapacity !== "boolean")
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid optimization options.",
    });
  }

  for (const workload of workloads) {
    const validationError = validateWorkload(workload);

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }
  }

  const lineResults = workloads.map(calculateWorkload);

  const optimizationResults = workloads.map((workload) =>
    optimizeWorkload(workload, options)
  );

  const totalInputCost = lineResults.reduce(
    (sum, item) => sum + item.inputCost,
    0
  );

  const totalOutputCost = lineResults.reduce(
    (sum, item) => sum + item.outputCost,
    0
  );

  const monthlyCost = totalInputCost + totalOutputCost;

  const optimizedMonthlyCost = optimizationResults.reduce(
    (sum, item) => sum + item.optimizedMonthlyCost,
    0
  );

  const totalMonthlySavings = Math.max(
    0,
    monthlyCost - optimizedMonthlyCost
  );

  const savingsBreakdown = {
    modelDowngrade: round(
      optimizationResults.reduce((sum, item) => sum + item.modelSavings, 0)
    ),
    promptCaching: round(
      optimizationResults.reduce((sum, item) => sum + item.cachingSavings, 0)
    ),
    batchProcessing: round(
      optimizationResults.reduce((sum, item) => sum + item.batchSavings, 0)
    ),
    trafficRouting: round(
      optimizationResults.reduce((sum, item) => sum + item.routingSavings, 0)
    ),
    committedCapacity: round(
      optimizationResults.reduce((sum, item) => sum + item.capacitySavings, 0)
    ),
  };

  const committedCapacityEnabled =
    options.simulateCommittedCapacity === true;

  return res.json({
    success: true,
    lineResults,
    summary: {
      workloadCount: lineResults.length,
      inputCost: round(totalInputCost),
      outputCost: round(totalOutputCost),
      monthlyCost: round(monthlyCost),
      yearlyCost: round(monthlyCost * 12),
      currency: "USD",
      optimizedMonthlyCost: round(optimizedMonthlyCost),
      optimizedYearlyCost: round(optimizedMonthlyCost * 12),
      monthlySavings: round(totalMonthlySavings),
      annualSavings: round(totalMonthlySavings * 12),
      savingsPercentage:
        monthlyCost > 0
          ? round((totalMonthlySavings / monthlyCost) * 100, 2)
          : 0,
      savingsBreakdown,
    },
    optimizationResults,
    optimizationAssumptions: {
      cacheDiscount:
        "Not applied. Provider-specific prompt caching prices and eligibility are not configured.",
      batchDiscount:
        "Not applied. Provider-specific batch prices and eligibility are not configured.",
      routingShare:
        "Illustrative 20% traffic-routing scenario using a cheaper same-tier price alternative. Quality equivalence is not verified.",
      committedCapacity: committedCapacityEnabled
        ? "Optional simulation enabled: illustrative 20% discount on remaining spend. Not a provider quote."
        : "Disabled by default. Can be enabled with optimizationOptions.simulateCommittedCapacity = true.",
      order: [
        "Model downgrade",
        "Prompt caching (not priced)",
        "Batch processing (not priced)",
        "Traffic routing scenario",
        "Optional committed capacity simulation",
      ],
      note:
        "Model tiers and routing are heuristic demonstrations, not measured quality benchmarks. Prices are provisional illustrative values. Caching and batch savings are excluded until verified provider-specific pricing is configured.",
    },
    notice:
      "Baseline and optimized estimates use provisional illustrative model prices. Model recommendations and routing alternatives require quality testing before production use.",
  });
});

// --------------------------------------------------
// FREE NATURAL-LANGUAGE WORKLOAD INTAKE
// --------------------------------------------------

app.post("/api/parse-workloads", async (req, res) => {
  let reservationId: string | null = null;

  try {
    if (!checkRateLimit(getClientIP(req))) {
      return res.status(429).json({
        success: false,
        message: "Request limit reached. Please wait 15 minutes before trying again.",
      });
    }

    const description = req.body?.description;

    if (
      typeof description !== "string" ||
      description.trim().length < 10 ||
      description.length > 4000
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Describe your AI usage in at least 10 characters and no more than 4,000 characters.",
      });
    }

    const localParsed = parseWorkloadDescription(description.trim());

    if (openai) {
      reservationId = reserveAIUsage();

      if (reservationId) {
        try {
          const completion = await openai.chat.completions.create({
            model: AI_MODEL,
            temperature: 0,
            max_tokens: 700,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content: `Extract one AI workload from the user's description. Return only a JSON object with these keys: provider, model, requests, inputTokens, outputTokens, taskType, qualityRequirement, repeatedPrefixPercent, batchEligiblePercent. Use null for any value not explicitly supported by the description. Do not invent numbers. provider and model must match this catalogue exactly: ${Object.entries(modelCatalog)
                  .map(([name, details]) => `${details.provider}: ${name}`)
                  .join("; ")}. taskType must be one of: ${taskTypes.join("; ")}. qualityRequirement must be one of: ${qualityRequirements.join("; ")}. Percentages must be numbers from 0 to 100. Requests and token counts must be non-negative numbers. Interpret values such as 10k as 10000 and 2 million as 2000000.`,
              },
              { role: "user", content: description.trim() },
            ],
          });

          const responseText = completion.choices[0]?.message?.content;
          if (!responseText) throw new Error("OpenAI returned an empty extraction.");

          const extracted = JSON.parse(responseText) as Record<string, unknown>;
          const base = localParsed.workload;
          const model =
            typeof extracted.model === "string" && modelCatalog[extracted.model]
              ? extracted.model
              : base.model;
          const provider = modelCatalog[model].provider;

          const numberOrFallback = (value: unknown, fallback: number) =>
            typeof value === "number" && Number.isFinite(value) ? value : fallback;

          const allowedTask =
            typeof extracted.taskType === "string" && taskTypes.includes(extracted.taskType)
              ? extracted.taskType
              : base.taskType;
          const allowedQuality =
            typeof extracted.qualityRequirement === "string" &&
            qualityRequirements.includes(extracted.qualityRequirement)
              ? extracted.qualityRequirement
              : base.qualityRequirement;

          const workload: Workload = {
            id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            provider,
            model,
            requests: numberOrFallback(extracted.requests, base.requests),
            inputTokens: numberOrFallback(extracted.inputTokens, base.inputTokens),
            outputTokens: numberOrFallback(extracted.outputTokens, base.outputTokens),
            taskType: allowedTask,
            qualityRequirement: allowedQuality,
            repeatedPrefixPercent: numberOrFallback(
              extracted.repeatedPrefixPercent,
              base.repeatedPrefixPercent
            ),
            batchEligiblePercent: numberOrFallback(
              extracted.batchEligiblePercent,
              base.batchEligiblePercent
            ),
          };

          const validationError = validateWorkload(workload);
          if (validationError) {
            throw new Error(`Extracted workload failed validation: ${validationError}`);
          }

          const usage = completion.usage;
          const actualCost = usage
            ? estimateOpenAICost(usage.prompt_tokens, usage.completion_tokens)
            : AI_RESERVATION_USD;
          settleAIUsage(reservationId, actualCost);
          reservationId = null;

          const inferredFields = Object.entries({
            model: extracted.model,
            requests: extracted.requests,
            inputTokens: extracted.inputTokens,
            outputTokens: extracted.outputTokens,
            repeatedPrefixPercent: extracted.repeatedPrefixPercent,
            batchEligiblePercent: extracted.batchEligiblePercent,
          })
            .filter(([, value]) => value === null || value === undefined)
            .map(([key]) => key);

          return res.json({
            success: true,
            workloads: [workload],
            inferredFields: [
              {
                workloadId: workload.id,
                fields: [...new Set([...localParsed.inferredFields, ...inferredFields])],
                needsReview: true,
              },
            ],
            message:
              "Description processed with OpenAI. Review extracted and inferred fields before calculating costs.",
            processingMode: `OpenAI ${AI_MODEL}`,
            aiUsage: getAIUsageSummary(),
          });
        } catch (error) {
          if (reservationId) {
            settleAIUsage(reservationId, AI_RESERVATION_USD);
            reservationId = null;
          }
          console.error(
            "OpenAI workload extraction failed; using local parser:",
            error instanceof Error ? error.message : "Unknown error"
          );
        }
      }
    }

    const validationError = validateWorkload(localParsed.workload);
    if (validationError) {
      return res.status(422).json({
        success: false,
        message: "The extracted workload needs correction.",
        validationError,
      });
    }

    return res.json({
      success: true,
      workloads: [localParsed.workload],
      inferredFields: [
        {
          workloadId: localParsed.workload.id,
          fields: localParsed.inferredFields,
          needsReview: localParsed.inferredFields.length > 0,
        },
      ],
      message: openai
        ? "OpenAI was unavailable or the daily AI budget was reached. Description processed locally; review inferred fields."
        : "Description processed locally. Review inferred fields and confirm the values before calculating costs.",
      processingMode: "Local rule-based parser",
      aiFallbackReason: openai
        ? "OpenAI request failed or the daily AI spending limit was reached."
        : "OPENAI_API_KEY is not configured.",
      aiUsage: openai ? getAIUsageSummary() : undefined,
    });
  } catch (error) {
    if (reservationId) {
      try {
        settleAIUsage(reservationId, AI_RESERVATION_USD);
      } catch {
        // Preserve the API error response if usage-ledger cleanup also fails.
      }
    }
    console.error("Workload parsing error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to process the description. You can enter workloads manually.",
    });
  }
});

// --------------------------------------------------
// LOCAL COST ANALYSIS - NO EXTERNAL AI API
// --------------------------------------------------

app.post("/api/ai-analysis", (req, res) => {
  try {
    if (!checkRateLimit(getClientIP(req))) {
      return res.status(429).json({
        success: false,
        message:
          "Request limit reached. Please wait 15 minutes before trying again.",
      });
    }

    const {
      provider,
      model,
      workType,
      inputTokens,
      outputTokens,
      monthlyRequests,
      monthlyCost,
      yearlyCost,
      recommendedModel,
      monthlySavings,
    } = req.body ?? {};

    if (
      typeof model !== "string" ||
      model.length > 100 ||
      typeof provider !== "string" ||
      provider.length > 100 ||
      typeof workType !== "string" ||
      workType.length > 100 ||
      !isValidNumber(inputTokens) ||
      !isValidNumber(outputTokens) ||
      !isValidNumber(monthlyRequests) ||
      !isValidNumber(monthlyCost) ||
      !isValidNumber(yearlyCost) ||
      inputTokens < 0 ||
      outputTokens < 0 ||
      monthlyRequests <= 0 ||
      monthlyCost < 0 ||
      yearlyCost < 0 ||
      (monthlySavings !== undefined && !isValidNumber(monthlySavings))
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid usage details for cost analysis.",
      });
    }

    const savings = isValidNumber(monthlySavings)
      ? monthlySavings
      : 0;

    const suggestions: string[] = [];

    if (monthlyCost === 0) {
      suggestions.push(
        "Your estimated monthly cost is zero for these inputs. Check that the selected model and token values are correct."
      );
    } else {
      suggestions.push(
        `Your estimated spending is $${round(monthlyCost, 2)} per month and $${round(yearlyCost, 2)} per year using ${provider} ${model}.`
      );
    }

    if (recommendedModel && recommendedModel !== model) {
      suggestions.push(
        `The cost optimizer identified ${recommendedModel} as a possible lower-cost alternative. Test its output quality against your current model before switching.`
      );
    }

    if (savings > 0) {
      suggestions.push(
        `The estimated optimization opportunity is $${round(savings, 2)} per month. This is a pricing-based estimate, not a guaranteed saving.`
      );
    }

    if (inputTokens > outputTokens * 3) {
      suggestions.push(
        "Your workload is input-token heavy. Review long prompts, repeated context, and unnecessary instructions to reduce input-token usage."
      );
    } else if (outputTokens > inputTokens * 2) {
      suggestions.push(
        "Your workload is output-token heavy. Review response length limits and avoid generating unnecessary detail."
      );
    }

    if (monthlyRequests >= 100000) {
      suggestions.push(
        "Your request volume is relatively high. Consider testing prompt reuse, batching where supported, and routing policies after checking provider-specific terms."
      );
    }

    if (workType.toLowerCase().includes("chat")) {
      suggestions.push(
        "For chatbot workloads, test a smaller model on routine questions while reserving more capable models for complex requests."
      );
    }

    suggestions.push(
      "All prices and model recommendations are illustrative. Verify current provider pricing and benchmark model quality before making production decisions."
    );

    return res.json({
      success: true,
      analysis: suggestions.map((item) => `• ${item}`).join("\n\n"),
      mode: "Local deterministic analysis",
      details: {
        provider,
        model,
        workType,
        monthlyRequests,
        inputTokens,
        outputTokens,
        monthlyCost: round(monthlyCost, 4),
        yearlyCost: round(yearlyCost, 4),
      },
    });
  } catch (error) {
    console.error("Local cost analysis error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to generate cost analysis right now.",
    });
  }
});

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

app.listen(PORT, () => {
  console.log(`TokenWise server running on port ${PORT}`);
  console.log(
    openai
      ? `Processing mode: OpenAI ${AI_MODEL} with local fallback (daily cap $${AI_DAILY_LIMIT_USD})`
      : "Processing mode: Free local rule-based processing (OPENAI_API_KEY not configured)"
  );
});

