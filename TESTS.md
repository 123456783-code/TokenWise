# TokenWise Test Results

## 1. Automated API Tests

| Test | Expected Result | Status |
|---|---|---|
| Health endpoint | Returns HTTP 200 | Passed |
| Model catalogue | Returns available models | Passed |
| GPT-4o input cost | Calculates $25 | Passed |
| GPT-4o output cost | Calculates $50 | Passed |
| Monthly and yearly cost | Calculates $75 and $900 | Passed |
| Negative token values | Rejects invalid input | Passed |
| Unsupported model | Rejects invalid input | Passed |
| Empty workload description | Returns HTTP 400 | Passed |

**Automated test result: 8 passed, 0 failed.**

Run tests with `npm test` while the backend is running.

## 2. Cost Engine Tests

| Test | Status |
|---|---|
| Input token cost | Passed |
| Output token cost | Passed |
| Total monthly cost | Passed |
| Model downgrade | Pending |
| Savings percentage | Pending |

## 3. AI Intake Validation

| Test | Status |
|---|---|
| Valid structured workload | Pending |
| Invalid model in AI output | Pending |
| Missing workload fields | Pending |
| OpenAI extraction end-to-end | Not verified |

## 4. Reliability and Security

| Check | Status |
|---|---|
| API health endpoint | Passed |
| Rate limiting | Pending |
| Request size restriction | Pending |
| Environment files excluded from Git | Pending |
| Local parsing fallback | Pending |

## 5. Manual Verification

- Frontend production build: Passed
- ESLint: Passed
- Dashboard and calculator: Manually tested
- PDF export: Previously manually tested
- OpenAI connection and health status: Passed
- OpenAI workload extraction: Validation issue remains unresolved

Only tests explicitly marked Passed have been verified.
