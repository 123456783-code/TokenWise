# TokenWise Architecture

## 1. Overview

TokenWise is an LLM cost optimization application that helps users estimate monthly AI model expenses and compare potential savings across different models and providers.

## 2. Technology Stack

### Frontend
- React
- TypeScript
- Vite
- CSS
- jsPDF

### Backend
- Node.js
- Express
- TypeScript
- REST API

### Development Tools
- Git and GitHub
- Visual Studio Code
- npm

## 3. Application Architecture

The application follows a client-server architecture.

1. Users enter workload information through the React frontend.
2. The frontend sends workload data to the Express backend.
3. The backend validates the input.
4. The cost engine calculates baseline and optimized costs.
5. Optimization logic evaluates model alternatives and potential savings.
6. The backend returns structured results.
7. The frontend displays cost comparisons and savings.

## 4. Backend API Endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| /api/health | GET | Health check |
| /api/models | GET | Retrieve model catalogue |
| /api/calculate | POST | Calculate one workload |
| /api/calculate-workloads | POST | Calculate multiple workloads |
| /api/parse-workloads | POST | Parse workload descriptions |
| /api/ai-analysis | POST | Generate workload insights |
| /api/ai-usage | GET | Retrieve AI usage information |

## 5. Cost Optimization

The cost engine considers:
- Model pricing
- Model downgrade opportunities
- Quality requirements
- Routing opportunities
- Committed capacity scenarios
- Potential caching and batch savings

Optimization results are estimates and depend on the configured pricing and assumptions.

## 6. Data Flow

User Input ? React Frontend ? Express API ? Validation ? Cost Engine ? Optimization ? JSON Response ? Results Dashboard

## 7. Security Considerations

- API keys must remain in server-side environment variables.
- API requests are rate-limited.
- Request payload size is restricted.
- User input is validated before calculations.
- Environment files must not be committed to Git.

## 8. Current Limitations

- Pricing values require verification against official provider pricing.
- Model tiers are heuristic classifications.
- Optimization recommendations are estimates, not guaranteed quality-equivalent replacements.
- Persistent multi-user storage and production deployment require additional implementation.
