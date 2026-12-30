# Triage Notes

Triage Notes is a small AI-assisted organizer for meeting notes, voice transcripts, and other messy text. It extracts a summary and action items, then keeps tasks in a unified dashboard for due dates, priorities, owners, completion, and search.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm start
```

Open `http://localhost:3000`.

To enable AI extraction, set an OpenAI-compatible API key before starting:

```bash
export OPENAI_API_KEY="your-key"
export OPENAI_MODEL="gpt-4o-mini" # optional
export OPENAI_BASE_URL="https://api.openai.com/v1/chat/completions" # optional
npm start
```

The app works without a key using its local fallback parser. Keep all secrets in environment variables; `.env` files are intentionally not needed or committed.

## Test

```bash
npm test
```

The tests cover three sample note sets in `samples/`.

## How to use

1. Choose **New note**.
2. Paste a title and messy notes.
3. Save the note to extract a summary and tasks.
4. Use Today, All tasks, or Notes to organize work.
5. Check tasks off, search across note content, or delete a note and its tasks.

Data is stored locally in `data/organizer.json`. Set `DATA_DIR` to move this file when deploying:

```bash
DATA_DIR=/var/lib/triage-notes npm start
```

## Decisions

- **Dependency-free Node server and vanilla browser UI:** This keeps setup fast, makes the app easy to audit, and avoids unnecessary build tooling for a small tool.
- **JSON file storage:** It is sufficient for a personal or demo organizer and makes the persisted shape visible. The API boundary would make a database migration straightforward.
- **OpenAI-compatible provider with a local fallback:** Real AI extraction is available when configured, while the app remains demonstrable and testable without API spend or credentials.
- **Priority and due-date filtering:** Tasks are sorted by urgency and due date; “Today” includes overdue and undated tasks, making it useful as an action list instead of hiding work.
- **Cross-note search:** Search spans titles, summaries, raw note text, owners, and dates so past notes remain useful.

## AI use

I used AI to accelerate initial implementation, UI scaffolding, test design, and documentation. I reviewed and edited the result manually, with particular attention to API validation, persistence, date parsing, and browser behavior.

## Example AI mistake and fix

During testing, a name appearing after “for” could be mistaken for an owner even when the sentence only described a deliverable, and the fallback parser could also miss owner names in sentences such as “Sam will...”. I limited owner extraction to clear patterns and added a name-before-“will/is to” pattern, while keeping owner extraction to text evidence only. The AI response prompt likewise says not to invent owners or dates.

## Samples

- `samples/1-project-kickoff.md` — project launch and owner/deadline extraction
- `samples/2-study-session.md` — personal study work and relative dates
- `samples/3-support-handoff.md` — incident tasks, criticality, and explicit dates

## Improvements with more time

- Add editable task fields and drag-and-drop ordering.
- Replace JSON storage with SQLite and support multiple users.
- Add deterministic scheduled due-date resolution for weekdays and “next Friday.”
- Improve AI extraction with source-line citations and a confidence score.
- Add PWA/offline support and end-to-end browser tests.
