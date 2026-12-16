# TokenWise Test Plan

## 1. Frontend and API Tests

| Test | Expected Result | Status |
|---|---|---|
| Frontend production build | Build completes successfully | Passed |
| Backend health endpoint | Returns healthy status | Verify |
| Model catalogue | Returns available models | Verify |
| Single workload calculation | Returns cost results | Passed |
| Multiple workload calculation | Returns combined cost results | Passed |
| Natural-language parsing | Returns structured workload data | Passed |
| Inferred field indicators | Displays inferred fields | Passed |
| PDF export | Downloads calculation report | Passed |

## 2. Cost Engine Tests

| Test | Expected Result | Status |
|---|---|---|
| Input token cost | Correct input cost | Pending |
| Output token cost | Correct output cost | Pending |
| Total cost | Input plus output cost | Pending |
| Model downgrade | Selects an eligible cheaper model | Pending |
| Savings percentage | Calculates savings correctly | Pending |

## 3. Input Validation Tests

| Test | Expected Result | Status |
|---|---|---|
| Negative token values | Rejects invalid input | Pending |
| Invalid model | Rejects unsupported model | Pending |
| Invalid provider | Rejects unsupported provider | Pending |
| Empty workload description | Returns validation error | Pending |

## 4. AI Intake Validation Tests

| Test | Expected Result | Status |
|---|---|---|
| Valid structured workload | Accepts valid workload data | Pending |
| Invalid model in AI output | Rejects invalid model | Pending |
| Missing workload fields | Applies documented defaults | Pending |

## 5. Reliability and Security Tests

- Verify API rate limiting.
- Verify request size restrictions.
- Confirm environment files are excluded from Git.
- Verify local parsing fallback.

## 6. Current Testing Notes

The frontend production build completed successfully.
Manual testing confirmed workload parsing, inferred-field display, multi-workload calculations, and PDF export.

Tests marked Pending must be executed before claiming full test coverage.

The current backend uses a local rule-based parser. OpenAI-powered intake has not yet been verified.
