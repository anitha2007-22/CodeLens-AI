import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import type { ExecutionResult } from '../types';

interface ConsoleOutputProps {
  result: ExecutionResult | null;
  isRunning: boolean;
  statusMessage: string | null;
  error: string | null;
  onRerun: () => void;
  onClose: () => void;
}

export const ConsoleOutput: React.FC<ConsoleOutputProps> = ({
  result,
  isRunning,
  statusMessage,
  error,
  onRerun,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const combinedText = result
    ? [
        ...result.logs.map((l) => l.text),
        result.stderr ? `STDERR:\n${result.stderr}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const handleCopy = async () => {
    if (!combinedText) return;
    try {
      await navigator.clipboard.writeText(combinedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section
      aria-label="Program execution output"
      className="border-t border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1120]"
    >
      {/* Output Console Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Output
          </span>

          {result && !isRunning && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span aria-hidden="true">·</span>
              <span>{result.runtimeLabel}</span>
              {typeof result.durationMs === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{result.durationMs} ms</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              {result.exitCode === 0 ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                  <span>Exit 0</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                  <XCircle className="w-3 h-3" aria-hidden="true" />
                  <span>Exit {result.exitCode}</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onRerun}
            disabled={isRunning}
            title="Run code again"
            aria-label="Run code again"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            {isRunning ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-3 h-3" aria-hidden="true" />
            )}
            <span>Re-run</span>
          </button>

          {combinedText && (
            <button
              type="button"
              onClick={handleCopy}
              title="Copy console output"
              aria-label="Copy console output"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              {copied ? (
                <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Close output console"
            aria-label="Close output console"
            className="rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Console Body */}
      <div className="max-h-56 overflow-y-auto px-4 py-3 font-mono text-[13px] leading-relaxed">
        {isRunning ? (
          <div className="flex items-center gap-2 text-xs font-sans text-slate-500 dark:text-slate-400 py-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" aria-hidden="true" />
            <span>{statusMessage || 'Running code...'}</span>
          </div>
        ) : error ? (
          <pre className="whitespace-pre-wrap break-words text-rose-600 dark:text-rose-400 text-xs">
            {error}
          </pre>
        ) : result?.htmlPreview ? (
          <div className="space-y-2">
            <iframe
              title="HTML/CSS live preview"
              sandbox="allow-scripts"
              srcDoc={result.htmlPreview}
              className="w-full h-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white"
            />
          </div>
        ) : result ? (
          <div className="space-y-2">
            {result.logs.length > 0 ? (
              <div className="space-y-0.5">
                {result.logs.map((entry, idx) => (
                  <pre
                    key={idx}
                    className={`whitespace-pre-wrap break-words ${
                      entry.level === 'error'
                        ? 'text-rose-600 dark:text-rose-400'
                        : entry.level === 'warn'
                          ? 'text-amber-700 dark:text-amber-300'
                          : entry.level === 'info'
                            ? 'text-indigo-600 dark:text-indigo-300'
                            : 'text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {entry.text}
                  </pre>
                ))}
              </div>
            ) : !result.stderr ? (
              <p className="text-xs font-sans text-slate-500 dark:text-slate-400 italic">
                Program finished with no output.
              </p>
            ) : null}

            {result.stderr && (
              <pre className="whitespace-pre-wrap break-words rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
                {result.stderr}
              </pre>
            )}

            {result.note && (
              <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                {result.note}
              </p>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
};
