# Pricing Sources

## Purpose
TokenWise uses per-million-token input and output prices to estimate LLM workload costs.

## Pricing Catalogue
The current model catalogue contains illustrative pricing estimates for:

- OpenAI
- Anthropic
- Google Gemini
- Mistral
- DeepSeek
- Groq

## Official Pricing References

- OpenAI: https://openai.com/api/pricing/
- Anthropic: https://www.anthropic.com/pricing
- Google Gemini: https://ai.google.dev/gemini-api/docs/pricing
- Mistral: https://mistral.ai/pricing
- DeepSeek: https://api-docs.deepseek.com/quick_start/pricing
- Groq: https://groq.com/pricing

## Calculation Method

Input cost:

(requests × input tokens per request × input price per million) / 1,000,000

Output cost:

(requests × output tokens per request × output price per million) / 1,000,000

Total cost = input cost + output cost.

## Important Disclaimer

The prices currently configured in the application are illustrative estimates and have not all been verified against current official provider pricing.

Before production use, verify each model's price, currency, context limits, caching rates, and batch pricing directly from its provider.

## Update Policy

Review official pricing whenever a provider changes its model catalogue or pricing.
