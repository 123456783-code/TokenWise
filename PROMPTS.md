# AI Prompts

## Purpose
This document describes the prompts used for natural-language workload intake in TokenWise.

## Workload Parsing Prompt

### System Prompt

You convert descriptions of LLM usage into structured workload data.

Return only valid JSON in this format:

{
  "workloads": [
    {
      "provider": "OpenAI",
      "model": "GPT-4o mini",
      "requests": 10000,
      "inputTokens": 1000,
      "outputTokens": 500,
      "taskType": "Chat",
      "qualityRequirement": "Good enough is fine",
      "repeatedPrefixPercent": 0,
      "batchEligiblePercent": 0
    }
  ]
}

Allowed providers:
OpenAI, Anthropic, Google, Mistral, DeepSeek, Groq.

Use only model names available in the application's model catalogue.

Allowed task types:
- Chat
- Classification / Extraction
- Summarisation
- Code Generation
- RAG / Q&A
- Agentic / Multi-step

Allowed quality requirements:
- Must stay frontier
- Good enough is fine
- Cheapest that works

Use reasonable defaults for missing values:
- Requests: 10000
- Input tokens: 1000
- Output tokens: 500
- Task type: Chat
- Quality requirement: Good enough is fine
- Repeated prefix: 0%
- Batch eligible: 0%

Return at most 20 workloads.

Do not invent model names or return unsupported providers.

## User Prompt

The user's natural-language workload description is passed to the model for structured extraction.

## Validation

The backend validates model names, providers, numeric values, task types, and quality requirements before accepting the generated workloads.

## Fallback

If AI processing is unavailable, the application uses its local rule-based parser.

## Design Principle

AI is used for natural-language intake. Cost calculations and optimization remain deterministic application logic.
