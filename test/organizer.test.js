import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fallbackAnalyze, analyzeText, server } from "../server.js";

const now = new Date("2026-12-30T12:00:00");

test("extracts actions and due dates from project kickoff notes", async () => {
  const text = await fs.readFile(new URL("../samples/1-project-kickoff.md", import.meta.url), "utf8");
  const result = fallbackAnalyze(text, now);
  assert.ok(result.summary);
  assert.ok(result.actionItems.some((item) => item.title.toLowerCase().includes("analytics") && item.dueDate === "2026-12-31"));
  assert.ok(result.actionItems.some((item) => item.owner === "Maya"));
});

test("extracts study actions and relative date", async () => {
  const text = await fs.readFile(new URL("../samples/2-study-session.md", import.meta.url), "utf8");
  const result = fallbackAnalyze(text, now);
  assert.ok(result.actionItems.some((item) => item.title.toLowerCase().includes("flashcards") && item.owner === "Jordan"));
  assert.ok(result.actionItems.some((item) => item.dueDate === "2026-12-31"));
});

test("extracts critical support work and explicit ISO date", async () => {
  const text = await fs.readFile(new URL("../samples/3-support-handoff.md", import.meta.url), "utf8");
  const result = fallbackAnalyze(text, now);
  assert.ok(result.actionItems.some((item) => item.priority === "high" && item.owner === "Sam"));
  assert.ok(result.actionItems.some((item) => item.dueDate === "2026-12-31"));
});

test("analyzeText has a working keyless fallback", async () => {
  delete process.env.OPENAI_API_KEY;
  const result = await analyzeText("Please send the report tomorrow.");
  assert.match(result.summary, /send the report|Please/i);
  assert.equal(result.actionItems.length, 1);
});

test("health endpoint responds", async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
