
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";

dotenv.config({ path: "server/.env" });

const app = express();
const PORT = process.env.PORT || 5000;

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

// All prices below are provisional illustrative demo values.
// Replace them with verified official pricing before production use.
// Prices are USD per million tokens.

const modelCatalog: Record<string, ModelDetails> = {
  "GPT-4o": {
    provider: "OpenAI",
    pricing: { input: 2.5, output: 10 },
    tier: "Flagship",
  },
  "GPT-4o mini": {
    provider: "OpenAI",
    pricing: { input: 0.15, output: 0.6 },
    tier: "Small",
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

// Optimization assumptions.
// These are demo assumptions, not guaranteed provider discounts.

const OPTIMIZATION = {
  cacheDiscount: 0.9,
  batchDiscount: 0.5,
  routingShare: 0.2,
  capacityDiscount: 0.2,
};

function isValidNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function round(value: number, decimals = 4): number {
  return Number(value.toFixed(decimals));
}

function calculateCost(
  workload: Workload,
  modelName: string
): { inputCost: number; outputCost: number; totalCost: number } {
  const pricing = modelCatalog[modelName].pricing;

  const inputCost =
    (workload.inputTokens / 1_000_000) *
    pricing.input *
    workload.requests;

  const outputCost =
    (workload.outputTokens / 1_000_000) *
    pricing.output *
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

  if (typeof workload.model !== "string" || !modelCatalog[workload.model]) {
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
    workload.inputTokens < 0 ||
    workload.outputTokens < 0
  ) {
    return "Requests must be greater than zero and token counts cannot be negative.";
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

// Select a lower-cost model from the same provider,
// while respecting the user's selected quality requirement.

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

  const candidates = Object.entries(modelCatalog)
    .filter(
      ([, details]) =>
        details.provider === workload.provider &&
        allowedTiers.includes(details.tier)
    )
    .map(([name]) => ({
      name,
      cost: calculateCost(workload, name).totalCost,
    }))
    .sort((a, b) => a.cost - b.cost);

  if (candidates.length === 0) {
    return workload.model;
  }

  const currentTier = modelCatalog[workload.model].tier;

  // Do not silently downgrade a model when the current model
  // already falls outside the user's selected quality requirement.
  if (!allowedTiers.includes(currentTier)) {
    return workload.model;
  }

  return candidates[0].name;
}

// Find a cheaper model from another provider with the same tier.
// This represents an illustrative routing alternative.

function getRoutingModel(
  workload: Workload,
  selectedModel: string
): string | null {
  const selectedTier = modelCatalog[selectedModel].tier;

  const selectedCost = calculateCost(workload, selectedModel).totalCost;

  const candidates = Object.entries(modelCatalog)
    .filter(
      ([name, details]) =>
        name !== selectedModel &&
        details.provider !== modelCatalog[selectedModel].provider &&
        details.tier === selectedTier
    )
    .map(([name]) => ({
      name,
      cost: calculateCost(workload, name).totalCost,
    }))
    .filter((candidate) => candidate.cost < selectedCost)
    .sort((a, b) => a.cost - b.cost);

  return candidates.length > 0 ? candidates[0].name : null;
}

// Calculate baseline and optimized costs.
// Each saving is applied sequentially to the remaining spend.
// This avoids counting the same dollar of savings twice.

function optimizeWorkload(workload: Workload) {
  const original = calculateCost(workload, workload.model);

  // Step 1: Model downgrade.
  const recommendedModel = getDowngradeModel(workload);
  const downgraded = calculateCost(workload, recommendedModel);

  const modelSavings = Math.max(
    0,
    original.totalCost - downgraded.totalCost
  );

  // Step 2: Prompt caching.
  // Assumption: 90% discount on the repeated input-prefix portion.
  const cacheEligibleInputCost =
    downgraded.inputCost * (workload.repeatedPrefixPercent / 100);

  const cachingSavings =
    cacheEligibleInputCost * OPTIMIZATION.cacheDiscount;

  const afterCaching = Math.max(
    0,
    downgraded.totalCost - cachingSavings
  );

  // Step 3: Batch processing.
  // Assumption: 50% discount on the eligible share of remaining spend.
  const batchSavings =
    afterCaching *
    (workload.batchEligiblePercent / 100) *
    OPTIMIZATION.batchDiscount;

  const afterBatch = Math.max(0, afterCaching - batchSavings);

  // Step 4: Routing.
  // Route 20% of traffic to a cheaper same-tier alternative, if available.
  const routingModel = getRoutingModel(workload, recommendedModel);

  let routingSavings = 0;

  if (routingModel) {
    const alternativeCost = calculateCost(workload, routingModel).totalCost;

    const routingDifference = Math.max(
      0,
      downgraded.totalCost - alternativeCost
    );

    const routingShareSavings =
      (routingDifference / Math.max(downgraded.totalCost, 0.000001)) *
      afterBatch *
      OPTIMIZATION.routingShare;

    routingSavings = Math.min(afterBatch, routingShareSavings);
  }

  const afterRouting = Math.max(0, afterBatch - routingSavings);

  // Step 5: Committed capacity.
  // Illustrative 20% discount on the remaining spend.
  const capacitySavings =
    afterRouting * OPTIMIZATION.capacityDiscount;

  const optimizedCost = Math.max(0, afterRouting - capacitySavings);

  const totalSavings = Math.max(
    0,
    original.totalCost - optimizedCost
  );

  return {
    id: workload.id,
    provider: workload.provider,
    originalModel: workload.model,
    recommendedModel,
    routingModel,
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
      cachingApplied: workload.repeatedPrefixPercent > 0,
      batchApplied: workload.batchEligiblePercent > 0,
      routingApplied: routingModel !== null,
      committedCapacityApplied: true,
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

// Health checks

app.get("/", (_req, res) => {
  res.send("TokenWise Backend is Running!");
});

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    message: "TokenWise API is working!",
  });
});

// Model catalogue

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
      "Prices are provisional illustrative demo values. Verify official provider pricing before relying on estimates.",
  });
});

// Original single-workload endpoint

app.post("/api/calculate", (req, res) => {
  const { model, inputTokens, outputTokens, monthlyRequests } = req.body;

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

// Multiple-workload calculation and optimization endpoint

app.post("/api/calculate-workloads", (req, res) => {
  const workloads = req.body?.workloads;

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
  const optimizationResults = workloads.map(optimizeWorkload);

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

  return res.json({
    success: true,

    // Existing fields retained for frontend compatibility.
    lineResults,
    summary: {
      workloadCount: lineResults.length,
      inputCost: round(totalInputCost),
      outputCost: round(totalOutputCost),
      monthlyCost: round(monthlyCost),
      yearlyCost: round(monthlyCost * 12),
      currency: "USD",

      // New optimization fields.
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
      cacheDiscount: "90% discount on repeated input-prefix tokens",
      batchDiscount: "50% discount on batch-eligible remaining spend",
      routingShare: "20% of traffic routed to a cheaper same-tier alternative",
      committedCapacity: "20% discount on remaining spend",
      order: [
        "Model downgrade",
        "Prompt caching",
        "Batch processing",
        "Traffic routing",
        "Committed capacity",
      ],
      note:
        "These are illustrative optimization assumptions, not verified provider-specific discounts. Actual eligibility and prices vary by provider, model, and contract.",
    },

    notice:
      "Baseline and optimized costs use provisional illustrative model prices. Verify official provider prices and quality tiers before relying on estimates.",
  });
});

// AI analysis endpoint

app.post("/api/ai-analysis", async (req, res) => {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({
        success: false,
        message: "OpenAI API key is missing. Check server/.env.",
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
    } = req.body;

    if (
      typeof model !== "string" ||
      typeof provider !== "string" ||
      typeof workType !== "string" ||
      !isValidNumber(inputTokens) ||
      !isValidNumber(outputTokens) ||
      !isValidNumber(monthlyRequests) ||
      !isValidNumber(monthlyCost) ||
      !isValidNumber(yearlyCost) ||
      inputTokens < 0 ||
      outputTokens < 0 ||
      monthlyRequests <= 0 ||
      monthlyCost < 0 ||
      yearlyCost < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid usage details for AI analysis.",
      });
    }

    const openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    const aiResponse = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "You are TokenWise, an AI API cost optimization assistant. Give concise, practical suggestions. Do not invent prices or claim estimates are actual bills. Mention that model quality should be checked before switching.",
        },
        {
          role: "user",
          content: `
Analyze this estimated AI usage:

Provider: ${provider}
Model: ${model}
Task: ${workType}
Average input tokens: ${inputTokens}
Average output tokens: ${outputTokens}
Monthly requests: ${monthlyRequests}
Estimated monthly cost: $${monthlyCost}
Estimated yearly cost: $${yearlyCost}
Suggested alternative: ${recommendedModel || "None"}
Potential monthly savings: $${Number.isFinite(monthlySavings) ? monthlySavings : 0}

Give a spending overview and practical optimization suggestions.
          `,
        },
      ],
      temperature: 0.4,
      max_tokens: 500,
    });

    const analysis = aiResponse.choices[0]?.message?.content;

    if (!analysis) {
      throw new Error("OpenAI returned an empty analysis.");
    }

    return res.json({
      success: true,
      analysis,
      model: "gpt-4o-mini",
    });
  } catch (error) {
    console.error("AI Analysis Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to generate AI analysis.",
    });
  }
});

app.listen(PORT, () => {
  console.log(`TokenWise server running on port ${PORT}`);
});
