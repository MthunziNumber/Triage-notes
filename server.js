import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const dataDir = process.env.DATA_DIR || path.join(__dirname, "data");
const dataFile = path.join(dataDir, "organizer.json");

await fs.mkdir(dataDir, { recursive: true });

async function readStore() {
  try {
    return JSON.parse(await fs.readFile(dataFile, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { notes: [], tasks: [] };
  }
}

async function writeStore(store) {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(dataFile, JSON.stringify(store, null, 2));
}

function isoDateFromText(text, now = new Date()) {
  const normalized = text.toLowerCase();
  let date = null;
  const named = normalized.match(/\b(today|tomorrow)\b/);
  if (named) {
    date = new Date(now);
    if (named[1] === "tomorrow") date.setDate(date.getDate() + 1);
  }
  const monthDate = normalized.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:,\s*(\d{4}))?\b/i);
  if (monthDate) {
    const months = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
    const month = months.findIndex((m) => monthDate[1].toLowerCase().startsWith(m));
    let year = monthDate[3] ? Number(monthDate[3]) : now.getFullYear();
    date = new Date(year, month, Number(monthDate[2]));
  }
  const numeric = normalized.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (numeric) date = new Date(`${numeric[1]}T12:00:00`);
  if (!date || Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function sentences(text) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export function fallbackAnalyze(text, now = new Date()) {
  const lines = sentences(text);
  const actionLines = lines.filter((line) =>
    /(^|[\s,.])(i will|we need|please|todo|action:|action item|follow up|follow-up|should|must|need to|by [a-z]|\bassign)/i.test(line)
  );
  const actionMap = new Map();
  for (const line of actionLines) {
    let title = line
      .replace(/^(?:action(?: item)?\s*:?\s*)/i, "")
      .replace(/^(?:i will|we need to|please)\s*/i, "")
      .replace(/[.!?]+$/, "")
      .trim();
    if (!title) continue;
    const ownerMatch = line.match(/\b(?:owner|for|assigned to)\s*:?\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?|\b[A-Z]\.[A-Z])\b/i);
    let owner = ownerMatch?.[1] || null;
    if (!owner) {
      const actionOwnerMatch = line.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:will|can|should|is to)\b/);
      if (actionOwnerMatch) owner = actionOwnerMatch[1];
    }
    const key = title.toLowerCase();
    if (!actionMap.has(key)) {
      actionMap.set(key, {
        title,
        owner,
        dueDate: isoDateFromText(line, now),
        priority: /\b(urgent|asap|critical|today|blocker)\b/i.test(line) ? "high" : /\b(next week|soon|important)\b/i.test(line) ? "medium" : "normal"
      });
    }
  }

  const summaryParts = lines
    .filter((line) => !/^(?:action|todo)\b/i.test(line))
    .slice(0, 3)
    .join(" ");
  const summary = summaryParts
    ? `${summaryParts.slice(0, 220)}${summaryParts.length > 220 ? "..." : ""}`
    : "No summary could be extracted.";

  return { summary, actionItems: [...actionMap.values()] };
}

export async function analyzeText(text) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return fallbackAnalyze(text);

  try {
    const response = await fetch(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `Extract a short summary and action items from messy notes. Return JSON: {"summary":"...","actionItems":[{"title":"...","owner":null|string,"dueDate":null|"YYYY-MM-DD","priority":"low"|"normal"|"medium"|"high"}]}. Do not invent owners or dates. Use the current date when relative dates are clear: ${new Date().toISOString().slice(0, 10)}.`
          },
          { role: "user", content: text }
        ]
      })
    });
    if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
    const payload = await response.json();
    const parsed = JSON.parse(payload.choices[0].message.content);
    if (typeof parsed.summary !== "string" || !Array.isArray(parsed.actionItems)) throw new Error("Invalid AI response");
    return parsed;
  } catch (error) {
    console.error("AI analysis failed; using fallback:", error.message);
    return fallbackAnalyze(text);
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error("Request is too large");
  }
  return JSON.parse(body || "{}");
}

function publicFile(file) {
  const resolved = path.resolve(publicDir, file);
  if (!resolved.startsWith(publicDir)) return null;
  return resolved;
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);
    if (request.method === "POST" && url.pathname === "/api/analyze") {
      const { text } = await readBody(request);
      if (typeof text !== "string" || !text.trim()) return sendJson(response, 400, { error: "Text is required." });
      return sendJson(response, 200, await analyzeText(text));
    }
    if (request.method === "GET" && url.pathname === "/api/notes") {
      return sendJson(response, 200, await readStore());
    }
    if (request.method === "POST" && url.pathname === "/api/notes") {
      const body = await readBody(request);
      if (!body.text?.trim()) return sendJson(response, 400, { error: "Text is required." });
      const analysis = await analyzeText(body.text);
      const store = await readStore();
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const note = { id, title: body.title?.trim() || "Untitled note", text: body.text, summary: analysis.summary, createdAt: now };
      const tasks = analysis.actionItems.map((item) => ({
        id: crypto.randomUUID(),
        noteId: id,
        title: item.title,
        owner: item.owner || null,
        dueDate: item.dueDate || null,
        priority: ["low", "normal", "medium", "high"].includes(item.priority) ? item.priority : "normal",
        done: false,
        createdAt: now
      }));
      store.notes.unshift(note);
      store.tasks.unshift(...tasks);
      await writeStore(store);
      return sendJson(response, 201, { note, tasks });
    }
    if (request.method === "PATCH" && url.pathname.startsWith("/api/tasks/")) {
      const id = decodeURIComponent(url.pathname.split("/").pop());
      const body = await readBody(request);
      const store = await readStore();
      const task = store.tasks.find((item) => item.id === id);
      if (!task) return sendJson(response, 404, { error: "Task not found." });
      for (const key of ["title", "owner", "dueDate", "priority", "done"]) {
        if (Object.hasOwn(body, key)) task[key] = body[key];
      }
      await writeStore(store);
      return sendJson(response, 200, task);
    }
    if (request.method === "DELETE" && url.pathname.startsWith("/api/notes/")) {
      const id = decodeURIComponent(url.pathname.split("/").pop());
      const store = await readStore();
      store.notes = store.notes.filter((note) => note.id !== id);
      store.tasks = store.tasks.filter((task) => task.noteId !== id);
      await writeStore(store);
      return sendJson(response, 200, { ok: true });
    }
    if (request.method === "GET" && url.pathname === "/api/health") {
      return sendJson(response, 200, { ok: true, ai: Boolean(process.env.OPENAI_API_KEY) });
    }
    if (request.method === "GET") {
      const requested = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      const file = publicFile(requested);
      if (!file) return sendJson(response, 404, { error: "Not found." });
      const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };
      try {
        const content = await fs.readFile(file);
        response.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
        return response.end(content);
      } catch (error) {
        if (error.code === "ENOENT") return sendJson(response, 404, { error: "Not found." });
        throw error;
      }
    }
    return sendJson(response, 405, { error: "Method not allowed." });
  } catch (error) {
    console.error(error);
    sendJson(response, error instanceof SyntaxError ? 400 : 500, { error: error instanceof SyntaxError ? "Invalid JSON." : "Server error." });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  server.listen(port, "0.0.0.0", () => console.log(`Triage Notes running at http://localhost:${port}`));
}

export { server };
