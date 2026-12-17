import test from "node:test";
import assert from "node:assert/strict";

const API = process.env.API_URL || "http://localhost:5000";

async function post(path: string, body: unknown) {
  return fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("health endpoint responds successfully", async () => {
  const response = await fetch(`${API}/api/health`);
  assert.equal(response.status, 200);
});

test("model catalogue returns available models", async () => {
  const response = await fetch(`${API}/api/models`);
  const data = await response.json();
  assert.equal(data.success, true);
  assert.ok(data.models.length > 0);
});

test("calculates GPT-4o input cost correctly", async () => {
  const response = await post("/api/calculate", {
    model: "GPT-4o",
    inputTokens: 1000,
    outputTokens: 0,
    monthlyRequests: 10000,
  });
  const data = await response.json();
  assert.equal(data.inputCost, 25);
});

test("calculates GPT-4o output cost correctly", async () => {
  const response = await post("/api/calculate", {
    model: "GPT-4o",
    inputTokens: 0,
    outputTokens: 500,
    monthlyRequests: 10000,
  });
  const data = await response.json();
  assert.equal(data.outputCost, 50);
});

test("calculates total and yearly cost correctly", async () => {
  const response = await post("/api/calculate", {
    model: "GPT-4o",
    inputTokens: 1000,
    outputTokens: 500,
    monthlyRequests: 10000,
  });
  const data = await response.json();
  assert.equal(data.monthlyCost, 75);
  assert.equal(data.yearlyCost, 900);
});

test("rejects negative token values", async () => {
  const response = await post("/api/calculate", {
    model: "GPT-4o",
    inputTokens: -100,
    outputTokens: 500,
    monthlyRequests: 10000,
  });
  assert.equal(response.status, 400);
});

test("rejects unsupported model", async () => {
  const response = await post("/api/calculate", {
    model: "Unknown Model",
    inputTokens: 1000,
    outputTokens: 500,
    monthlyRequests: 10000,
  });
  assert.equal(response.status, 400);
});

test("rejects empty workload description", async () => {
  const response = await post("/api/parse-workloads", {
    description: "",
  });
  assert.equal(response.status, 400);
});
