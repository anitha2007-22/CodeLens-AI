import { transform } from 'sucrase';
import type { CodeLanguage, ExecutionLogEntry, ExecutionResult } from '../types';
import { detectCodeLanguageHeuristic } from './codeUtils';

const JS_SANDBOX_TIMEOUT_MS = 5000;
const PYTHON_EXEC_TIMEOUT_MS = 12000;
const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/';

let pythonWorker: Worker | null = null;
let pythonWorkerReady = false;

function getSandboxIframeHtml(runId: string): string {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<script>
(() => {
  const RUN_ID = ${JSON.stringify(runId)};
  const send = (payload) => window.parent.postMessage({ source: 'codelens-sandbox', runId: RUN_ID, ...payload }, '*');

  const formatArg = (val, seen = new WeakSet()) => {
    if (val === null) return 'null';
    if (val === undefined) return 'undefined';
    if (typeof val === 'string') return val;
    if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint' || typeof val === 'symbol') {
      return String(val);
    }
    if (val instanceof Error) {
      return val.stack || (val.name + ': ' + val.message);
    }
    if (typeof val === 'function') {
      return '[Function: ' + (val.name || 'anonymous') + ']';
    }
    if (typeof val === 'object') {
      if (seen.has(val)) return '[Circular]';
      seen.add(val);
      try {
        return JSON.stringify(val, (k, v) => {
          if (typeof v === 'bigint') return v.toString() + 'n';
          if (typeof v === 'function') return '[Function]';
          if (typeof v === 'object' && v !== null) {
            if (seen.has(v)) return '[Circular]';
          }
          return v;
        }, 2);
      } catch {
        return Object.prototype.toString.call(val);
      }
    }
    return String(val);
  };

  const emitLog = (level, args) => {
    const text = Array.from(args).map((a) => formatArg(a)).join(' ');
    send({ type: 'log', level, text });
  };

  console.log = (...args) => emitLog('stdout', args);
  console.info = (...args) => emitLog('info', args);
  console.debug = (...args) => emitLog('stdout', args);
  console.warn = (...args) => emitLog('warn', args);
  console.error = (...args) => emitLog('error', args);
  console.table = (data) => emitLog('stdout', [data]);

  // Block network access inside sandboxed execution
  const blocked = () => { throw new Error('Network requests are disabled inside the code sandbox.'); };
  try { window.fetch = blocked; } catch {}
  try { window.XMLHttpRequest = function() { blocked(); }; } catch {}
  try { window.WebSocket = function() { blocked(); }; } catch {}
  try { window.EventSource = function() { blocked(); }; } catch {}

  window.addEventListener('message', async (event) => {
    if (!event.data || event.data.type !== 'exec' || event.data.runId !== RUN_ID) return;
    const code = String(event.data.code || '');
    const start = performance.now();
    try {
      const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
      const fn = new AsyncFunction(code);
      const result = await fn();
      if (result !== undefined) {
        send({ type: 'log', level: 'info', text: '↳ ' + formatArg(result) });
      }
      send({ type: 'done', exitCode: 0, durationMs: Math.round(performance.now() - start) });
    } catch (err) {
      send({
        type: 'error',
        text: err instanceof Error ? (err.stack || err.message) : String(err),
        durationMs: Math.round(performance.now() - start),
      });
    }
  });

  send({ type: 'ready' });
})();
</script>
</body>
</html>`;
}

async function runJsTsInSandbox(code: string, isTypeScript: boolean): Promise<ExecutionResult> {
  let executable = code;
  if (isTypeScript) {
    try {
      executable = transform(code, { transforms: ['typescript', 'jsx'] }).code;
    } catch (err) {
      return {
        runtimeLabel: 'TypeScript · Browser sandbox',
        isSimulated: false,
        logs: [],
        stderr: err instanceof Error ? err.message : 'TypeScript compilation error.',
        exitCode: 1,
      };
    }
  }

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const logs: ExecutionLogEntry[] = [];

  return new Promise<ExecutionResult>((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.display = 'none';
    iframe.setAttribute('aria-hidden', 'true');

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timer);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const finish = (result: ExecutionResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({
        runtimeLabel: `${isTypeScript ? 'TypeScript' : 'JavaScript'} · Browser sandbox`,
        isSimulated: false,
        logs,
        stderr: 'Execution timed out after 5 seconds (possible infinite loop).',
        exitCode: 124,
        durationMs: JS_SANDBOX_TIMEOUT_MS,
      });
    }, JS_SANDBOX_TIMEOUT_MS);

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data = event.data;
      if (!data || data.source !== 'codelens-sandbox' || data.runId !== runId) return;

      if (data.type === 'ready') {
        iframe.contentWindow?.postMessage({ type: 'exec', runId, code: executable }, '*');
      } else if (data.type === 'log') {
        logs.push({ level: data.level || 'stdout', text: String(data.text ?? '') });
      } else if (data.type === 'error') {
        finish({
          runtimeLabel: `${isTypeScript ? 'TypeScript' : 'JavaScript'} · Browser sandbox`,
          isSimulated: false,
          logs,
          stderr: String(data.text ?? 'Runtime error'),
          exitCode: 1,
          durationMs: typeof data.durationMs === 'number' ? data.durationMs : undefined,
        });
      } else if (data.type === 'done') {
        finish({
          runtimeLabel: `${isTypeScript ? 'TypeScript' : 'JavaScript'} · Browser sandbox`,
          isSimulated: false,
          logs,
          exitCode: 0,
          durationMs: typeof data.durationMs === 'number' ? data.durationMs : undefined,
        });
      }
    };

    window.addEventListener('message', onMessage);
    iframe.srcdoc = getSandboxIframeHtml(runId);
    document.body.appendChild(iframe);
  });
}

function createPythonWorker(): Worker {
  const workerScript = `
    let pyodide = null;
    async function ensurePyodide() {
      if (pyodide) return pyodide;
      importScripts(${JSON.stringify(`${PYODIDE_INDEX_URL}pyodide.js`)});
      pyodide = await loadPyodide({ indexURL: ${JSON.stringify(PYODIDE_INDEX_URL)} });
      return pyodide;
    }

    self.onmessage = async (event) => {
      const { id, code } = event.data;
      try {
        if (!pyodide) {
          self.postMessage({ id, type: 'status', message: 'Loading Python 3 runtime (first run only)...' });
        }
        const py = await ensurePyodide();
        self.postMessage({ id, type: 'runtime_ready' });

        const start = performance.now();
        py.globals.set('__codelens_user_code', String(code || ''));
        const resultJson = await py.runPythonAsync(\`
import sys, io, traceback, json
__stdout = io.StringIO()
__stderr = io.StringIO()
__old_out, __old_err = sys.stdout, sys.stderr
sys.stdout, sys.stderr = __stdout, __stderr
__exit_code = 0
try:
    exec(compile(__codelens_user_code, '<main.py>', 'exec'), {'__name__': '__main__'})
except BaseException:
    __exit_code = 1
    traceback.print_exc(file=__stderr)
finally:
    sys.stdout, sys.stderr = __old_out, __old_err
json.dumps({
    'stdout': __stdout.getvalue(),
    'stderr': __stderr.getvalue(),
    'exitCode': __exit_code
})
\`);
        const parsed = JSON.parse(resultJson);
        self.postMessage({
          id,
          type: 'result',
          stdout: parsed.stdout || '',
          stderr: parsed.stderr || '',
          exitCode: Number(parsed.exitCode) || 0,
          durationMs: Math.round(performance.now() - start),
        });
      } catch (err) {
        self.postMessage({
          id,
          type: 'load_error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    };
  `;

  const blob = new Blob([workerScript], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  return worker;
}

async function runPythonInSandbox(
  code: string,
  onStatus?: (msg: string) => void
): Promise<ExecutionResult> {
  if (!pythonWorker) {
    pythonWorker = createPythonWorker();
    pythonWorkerReady = false;
  }

  const worker = pythonWorker;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return new Promise<ExecutionResult>((resolve, reject) => {
    let settled = false;
    let execTimer: number | null = null;

    const startExecTimer = () => {
      if (execTimer !== null) window.clearTimeout(execTimer);
      execTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        worker.terminate();
        pythonWorker = null;
        pythonWorkerReady = false;
        resolve({
          runtimeLabel: 'Python 3 · Browser sandbox',
          isSimulated: false,
          logs: [],
          stderr: 'Execution timed out after 12 seconds (possible infinite loop).',
          exitCode: 124,
          durationMs: PYTHON_EXEC_TIMEOUT_MS,
        });
      }, PYTHON_EXEC_TIMEOUT_MS);
    };

    if (pythonWorkerReady) {
      startExecTimer();
    }

    const cleanup = () => {
      if (execTimer !== null) window.clearTimeout(execTimer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.id !== runId) return;

      if (data.type === 'status') {
        onStatus?.(data.message);
      } else if (data.type === 'runtime_ready') {
        pythonWorkerReady = true;
        onStatus?.('Running Python 3...');
        startExecTimer();
      } else if (data.type === 'result') {
        if (settled) return;
        settled = true;
        cleanup();

        const logs: ExecutionLogEntry[] = [];
        if (data.stdout) {
          const lines = String(data.stdout).replace(/\n$/, '').split('\n');
          for (const line of lines) {
            logs.push({ level: 'stdout', text: line });
          }
        }

        resolve({
          runtimeLabel: 'Python 3 · Browser sandbox',
          isSimulated: false,
          logs,
          stderr: data.stderr ? String(data.stderr).trimEnd() : undefined,
          exitCode: Number(data.exitCode) || 0,
          durationMs: typeof data.durationMs === 'number' ? data.durationMs : undefined,
        });
      } else if (data.type === 'load_error') {
        if (settled) return;
        settled = true;
        cleanup();
        worker.terminate();
        pythonWorker = null;
        pythonWorkerReady = false;
        reject(new Error(data.message || 'Python runtime unavailable'));
      }
    };

    const onError = (err: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate();
      pythonWorker = null;
      pythonWorkerReady = false;
      reject(new Error(err.message || 'Python worker error'));
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ id: runId, code });
  });
}

async function runSimulatedViaServer(
  code: string,
  language: CodeLanguage,
  fallbackReason?: string
): Promise<ExecutionResult> {
  const start = performance.now();
  const res = await fetch('/api/simulate-run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, language }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to run code (${res.status})`);
  }

  const logs: ExecutionLogEntry[] = [];
  if (typeof data.stdout === 'string' && data.stdout.length > 0) {
    const lines = data.stdout.replace(/\n$/, '').split('\n');
    for (const line of lines) {
      logs.push({ level: 'stdout', text: line });
    }
  }

  const langLabel = data.detectedLanguage || (language === 'Auto-detect' ? 'Code' : language);
  return {
    runtimeLabel: `${langLabel} · Simulated trace`,
    isSimulated: true,
    logs,
    stderr: typeof data.stderr === 'string' && data.stderr.trim() ? data.stderr.trim() : undefined,
    exitCode: typeof data.exitCode === 'number' ? data.exitCode : 0,
    durationMs: Math.round(performance.now() - start),
    note: fallbackReason || (typeof data.note === 'string' && data.note.trim() ? data.note.trim() : undefined),
  };
}

export async function executeUserCode(
  code: string,
  language: CodeLanguage,
  onStatus?: (msg: string) => void
): Promise<ExecutionResult> {
  const resolved =
    language === 'Auto-detect' ? detectCodeLanguageHeuristic(code) : language;

  if (resolved === 'JavaScript') {
    onStatus?.('Running in sandbox...');
    return runJsTsInSandbox(code, false);
  }

  if (resolved === 'TypeScript') {
    onStatus?.('Compiling TypeScript & running...');
    return runJsTsInSandbox(code, true);
  }

  if (resolved === 'HTML/CSS') {
    const trimmed = code.trimStart();
    const htmlDoc = trimmed.startsWith('<')
      ? code
      : `<!doctype html><html><head><style>${code}</style></head><body><div class="preview-note">CSS loaded. Add HTML elements to preview styles.</div></body></html>`;
    return {
      runtimeLabel: 'HTML/CSS · Live sandbox preview',
      isSimulated: false,
      htmlPreview: htmlDoc,
      logs: [],
      exitCode: 0,
    };
  }

  if (resolved === 'Python') {
    try {
      return await runPythonInSandbox(code, onStatus);
    } catch {
      onStatus?.('Tracing Python output...');
      return runSimulatedViaServer(
        code,
        'Python',
        'Browser Python runtime could not be loaded; showing AI-traced output.'
      );
    }
  }

  onStatus?.(`Tracing ${resolved} output...`);
  return runSimulatedViaServer(code, resolved);
}
