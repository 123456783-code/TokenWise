# TokenWise – AI Cost Optimizer

**Understand AI Costs. Optimize Smarter.**

TokenWise is an AI-powered LLM cost optimization platform that helps developers and businesses estimate, compare, and optimize their monthly spending across different AI model providers.

## Live Demo

- **Frontend:** https://token-wise-eight.vercel.app
- **Backend API:** https://tokenwise-jydz.onrender.com
- **GitHub Repository:** https://github.com/123456783-code/TokenWise

## Features

- **Multi-provider model catalogue:** Compare models from OpenAI, Anthropic, Google, Mistral, DeepSeek, and Groq.
- **LLM cost calculator:** Estimate monthly and yearly AI API expenses.
- **Multi-workload analysis:** Calculate costs across multiple workloads.
- **AI workload intake:** Convert natural-language workload descriptions into structured inputs, with local fallback support.
- **Cost optimization:** Explore model downgrades, prompt caching, batch processing, traffic routing, and committed-capacity scenarios.
- **PDF export:** Export cost analysis reports.
- **Responsive interface:** Dark-themed dashboard with a modern, responsive design.

## Tech Stack

### Frontend
- React
- TypeScript
- Vite
- CSS

### Backend
- Node.js
- Express.js
- TypeScript
- OpenAI API

### Tools and Deployment
- Git and GitHub
- ESLint
- Node.js Test Runner
- Vercel (Frontend)
- Render (Backend)

## Architecture

TokenWise uses a React frontend connected to an Express backend through REST APIs.

The AI integration assists with workload intake, while cost calculations are handled by a deterministic backend cost engine.

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/123456783-code/TokenWise.git
cd TokenWise
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create `server/.env` and configure:

```env
PORT=5000
OPENAI_API_KEY=your_api_key_here
```

Never commit your actual API key.

### 4. Start the backend

```bash
npm run server
```

### 5. Start the frontend

Open another terminal:

```bash
npm run dev
```

## Testing and Build

Run automated tests:

```bash
npm test
```

Run ESLint:

```bash
npm run lint
```

Create a production build:

```bash
npm run build
```

## API Endpoints

| Endpoint | Purpose |
|---|---|
| `/api/health` | Backend health check |
| `/api/models` | Retrieve model catalogue |
| `/api/calculate` | Calculate workload cost |
| `/api/calculate-workloads` | Analyze multiple workloads |
| `/api/parse-workloads` | Parse workload descriptions |
| `/api/ai-analysis` | Generate AI-assisted analysis |
| `/api/ai-usage` | Check AI usage information |

## Optimization Disclaimer

Optimization savings are illustrative estimates based on configurable assumptions. Actual provider pricing, caching eligibility, batch discounts, and model performance may vary. Verify current provider pricing and test model quality before making purchasing decisions.

## Author

**Anagha Suryawanshi**

- GitHub: https://github.com/123456783-code
- LinkedIn: https://linkedin.com/in/anagha-suryawanshi-25688a268

---

**Built with React, TypeScript, Node.js, and AI.**