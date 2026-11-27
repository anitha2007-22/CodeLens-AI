# CodeLens — AI Code Explainer, Reviewer & Sandbox Runner

**CodeLens** is a full-stack developer workbench for understanding, auditing, refactoring, and executing source code in real time. Built with React 19, CodeMirror 6, Tailwind CSS v4, Express, and server-side Gemini AI streaming, it combines an IDE-grade code editor with structured bug diagnostics, side-by-side refactoring diffs, live code execution, and contextual follow-up Q&A.

---

## Key Capabilities

### 1. IDE-Grade Editor & Multi-Language Tooling
- **CodeMirror 6 Workspace**: Syntax highlighting, line numbers, One Dark / clean light themes, and keyboard-accessible controls across **12 languages + Auto-detect** (`Python`, `JavaScript`, `TypeScript`, `Java`, `C`, `C++`, `C#`, `Go`, `Rust`, `PHP`, `SQL`, `HTML/CSS`).
- **Up to 100,000 Characters**: Supports large source files (up to `100,000` characters / `500 KB` file upload) with live line and character counters.
- **Auto-Formatting**: Built-in **Format Code** action powered by Prettier (`JS`, `TS`, `HTML/CSS`) and `sql-formatter` (`SQL`), with smart indentation cleanup for brace-based languages.
- **Quick Input Actions**: Upload local source files (auto-selecting language by file extension), paste directly from clipboard, load curated sample snippets, or clear the workspace in one click.

### 2. Three Primary Analysis Modes + Quick Generators
- **Explain**: Streaming markdown walkthrough with a one-paragraph summary, step-by-step section breakdown, key concepts, and time/space complexity analysis.
- **Review**: Structured JSON audit grouped into **Bugs**, **Security**, **Performance**, **Readability**, and **Best Practices**, featuring:
  - Overall quality score (`/10`) with concise justification.
  - Severity badges (`High`, `Medium`, `Low`), exact line references, impact explanations, and suggested fixes.
  - **Interactive Editor Highlighting**: Clicking any issue focuses and highlights the corresponding lines directly inside CodeMirror with severity gutter markers and hover tooltips.
- **Improve**: Generates a refactored version of the snippet alongside a **side-by-side diff** (`diff`) highlighting additions and removals, plus a changelog explaining what changed and why.
- **One-Click Utilities**: **Generate unit tests** and **Add comments/docstrings** tailored to the active code and language.

### 3. Live Code Execution & Compiler-Checked Console
- **JavaScript / TypeScript**: Transpiled in-browser via `sucrase` and executed inside a strict sandboxed `<iframe sandbox="allow-scripts">` with console log/warn/error capture and execution timing.
- **Python 3**: Executed client-side inside a Pyodide Web Worker (with graceful handling when offline).
- **HTML / CSS**: Instant live visual preview inside an isolated sandboxed frame.
- **Compiled & Query Languages (`Java`, `C`, `C++`, `C#`, `Go`, `Rust`, `PHP`, `SQL`)**: Strict compiler/syntax verification and simulated execution trace via `/api/simulate-run`, surfacing real syntax or class-naming errors (e.g., `Main.java` public class rules) with non-zero exit codes instead of masking broken code.

### 4. Streaming UX, Context Chat & Local History
- **Real-Time SSE Streaming**: Skeleton loaders, live token streaming, **Stop** cancellation, and **Retry** error recovery.
- **Follow-Up Chat**: Multi-turn Q&A panel anchored below the analysis results that preserves the code and prior analysis as context.
- **Export & Reuse**: Per-block copy buttons on highlighted code snippets, full-result copy, and `.md` file download.
- **Persistent History**: Saves the last **10** analyses in `localStorage` via a slide-over History drawer to reopen or delete past sessions.
- **Customization**: Explanation depth (**Beginner**, **Intermediate**, **Expert**), **8 output languages** (`English`, `Hindi`, `Spanish`, `French`, `German`, `Japanese`, `Portuguese`, `Chinese`), and dark/light theme persistence.

---

## Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│  React 19 + Vite Client (src/)                                          │
│                                                                         │
│  ┌───────────────────────────┐   ┌───────────────────────────────────┐  │
│  │ CodeEditor (CodeMirror 6) │   │ Analysis Output & Follow-Up Chat  │  │
│  │ • 12 languages + auto     │   │ • SSE streaming markdown & diffs  │  │
│  │ • Issue line decorations  │   │ • Collapsible structured review   │  │
│  │ • Prettier / SQL format   │   │ • Copy / .md export / History(10) │  │
│  └─────────────┬─────────────┘   └─────────────────▲─────────────────┘  │
│                │                                   │                    │
│  ┌─────────────▼─────────────┐                     │                    │
│  │ Sandboxed Runner          │                     │                    │
│  │ • JS/TS: sucrase + iframe │                     │                    │
│  │ • Python: Pyodide worker  │                     │                    │
│  │ • HTML/CSS: live iframe   │                     │                    │
│  └───────────────────────────┘                     │                    │
└────────────────────────────────────────────────────┼────────────────────┘
                                                     │ HTTP / SSE (JSON)
┌────────────────────────────────────────────────────▼────────────────────┐
│  Express Server (server.ts — Port 3000)                                 │
│                                                                         │
│  • POST /api/analyze       → Streaming SSE (Explain / Review / Improve  │
│                              / Tests / Comments) + 100-entry LRU cache  │
│  • POST /api/chat          → Contextual follow-up Q&A SSE stream        │
│  • POST /api/simulate-run  → Strict compile/syntax check + trace JSON   │
│  • GET  /api/health        → Liveness check                             │
│                                                                         │
│  Resilience: Model failover + exponential backoff retries               │
│  Security:   Untrusted code delimiter isolation; server-side API key    │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Motion |
| **Editor & Code UI** | CodeMirror 6 (`@codemirror/*`), `prism-react-renderer`, `react-markdown`, `remark-gfm`, `diff` |
| **Formatting & Execution** | Prettier 3, `sql-formatter`, `sucrase`, Pyodide Web Worker, sandboxed `<iframe>` |
| **Backend** | Node.js (v22+), Express 4, `tsx`, `dotenv` |
| **AI SDK** | `@google/genai` (server-side streaming, structured JSON schemas, thinking support) |

---

## Project Structure

```text
.
├── server.ts                  # Express server, Vite dev middleware, SSE AI endpoints & LRU cache
├── index.html                 # Entry HTML, metadata, Google Fonts (Inter, JetBrains Mono, Fraunces)
├── metadata.json              # App metadata and capability declarations
├── package.json               # Scripts and dependencies
├── .env.example               # Environment variable template
└── src/
    ├── App.tsx                # Main two-column workspace, state orchestration & mobile bottom tabs
    ├── index.css              # Tailwind v4 theme tokens & CodeMirror/scrollbar styles
    ├── types.ts               # Shared TypeScript interfaces for modes, issues, diffs, chat & history
    ├── components/
    │   ├── CodeEditor.tsx     # CodeMirror 6 wrapper with line highlights, gutters & hover tooltips
    │   ├── ConsoleOutput.tsx  # Execution console & live HTML/CSS preview panel
    │   ├── ReviewView.tsx     # Quality score header & collapsible category issue cards
    │   ├── ImproveView.tsx    # Refactored code, side-by-side line diff & changelog
    │   ├── MarkdownRenderer.tsx # Syntax-highlighted markdown blocks with copy buttons
    │   ├── FollowUpChat.tsx   # Contextual Q&A thread below results
    │   ├── HistoryDrawer.tsx  # Slide-over drawer for last 10 localStorage analyses
    │   └── ToastContainer.tsx # Accessible toast notifications
    └── utils/
        ├── codeUtils.ts       # Language list, sample snippets, character limit (100,000) & parsers
        ├── formatCode.ts      # Prettier, SQL formatter & fallback indentation utilities
        └── codeRunner.ts      # Sandboxed JS/TS/HTML runner, Pyodide worker & API trace client
```

---

## Getting Started

### Prerequisites
- **Node.js** `22.18+`
- A valid **`GEMINI_API_KEY`**

### 1. Configure Environment Variables
Copy `.env.example` to `.env` and add your Gemini API key:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY="your_gemini_api_key_here"
APP_URL="http://localhost:3000"
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Run in Development
Starts Express with Vite middleware on `http://localhost:3000`:
```bash
npm run dev
```

### 4. Production Build & Start
```bash
npm run build
npm start
```

### 5. Type-Check
```bash
npm run lint
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + Enter` / `Cmd + Enter` | Run analysis in the active mode |
| `Enter` *(in Follow-up Chat)* | Send follow-up question |
| `Shift + Enter` *(in Follow-up Chat)* | Insert a new line |

---

## API Reference

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Health check returning `{ "ok": true }`. |
| `/api/analyze` | `POST` | Streams analysis results over SSE (`explain`, `review`, `improve`, `tests`, `comments`). Accepts up to `100,000` characters (`1mb` JSON limit) and caches responses in an in-memory 100-entry / 15-minute LRU cache. |
| `/api/chat` | `POST` | Streams contextual follow-up answers over SSE using the active code, previous analysis, and conversation history. |
| `/api/simulate-run` | `POST` | Performs compiler/syntax validation and simulated stdout/stderr execution trace for compiled languages and SQL. |

---

## Security & Reliability Design

- **Server-Side API Key Isolation**: `GEMINI_API_KEY` is read strictly on the Node.js backend (`process.env`) and never exposed to the browser bundle.
- **Untrusted Code Isolation**: Pasted code is wrapped in explicit `<untrusted_user_code>` delimiters in system prompts so embedded instructions inside user snippets are ignored.
- **No Host Execution**: User code is never executed on the Node.js backend; browser-runnable languages run inside opaque `sandbox="allow-scripts"` iframes or isolated Web Workers.
- **Quota & Network Resilience**: Automatic model failover (`gemini-4-hydrogen` → `gemini-3.1-flash-lite`), exponential backoff retries on transient rate limits, and clean SSE disconnect handling.
