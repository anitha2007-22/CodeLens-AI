import React, { useMemo, useState } from 'react';
import { diffLines } from 'diff';
import { Highlight, themes } from 'prism-react-renderer';
import { Check, Code2, Columns2, Copy } from 'lucide-react';
import type { CodeLanguage, ImproveResult } from '../types';
import { languageToPrismId } from '../utils/codeUtils';

interface ImproveViewProps {
  originalCode: string;
  improve: ImproveResult;
  language: CodeLanguage;
  isDark: boolean;
  onCopyCode: (text: string, label: string) => void;
}

interface DiffRow {
  leftNum: number | null;
  leftText: string;
  leftType: 'removed' | 'context' | 'empty';
  rightNum: number | null;
  rightText: string;
  rightType: 'added' | 'context' | 'empty';
}

function buildSideBySideRows(original: string, refactored: string): {
  rows: DiffRow[];
  additions: number;
  removals: number;
} {
  const changes = diffLines(original, refactored);
  const rows: DiffRow[] = [];
  let leftLine = 1;
  let rightLine = 1;
  let additions = 0;
  let removals = 0;

  let i = 0;
  while (i < changes.length) {
    const part = changes[i];
    const next = changes[i + 1];

    const splitLines = (val: string) => {
      const lines = val.split('\n');
      if (lines.length > 0 && lines[lines.length - 1] === '') {
        lines.pop();
      }
      return lines;
    };

    // Pair consecutive removed + added blocks side-by-side
    if (part.removed && next && next.added) {
      const removedLines = splitLines(part.value);
      const addedLines = splitLines(next.value);
      const maxLen = Math.max(removedLines.length, addedLines.length);

      removals += removedLines.length;
      additions += addedLines.length;

      for (let j = 0; j < maxLen; j++) {
        const hasLeft = j < removedLines.length;
        const hasRight = j < addedLines.length;
        rows.push({
          leftNum: hasLeft ? leftLine++ : null,
          leftText: hasLeft ? removedLines[j] : '',
          leftType: hasLeft ? 'removed' : 'empty',
          rightNum: hasRight ? rightLine++ : null,
          rightText: hasRight ? addedLines[j] : '',
          rightType: hasRight ? 'added' : 'empty',
        });
      }
      i += 2;
      continue;
    }

    const lines = splitLines(part.value);
    if (part.removed) {
      removals += lines.length;
      for (const line of lines) {
        rows.push({
          leftNum: leftLine++,
          leftText: line,
          leftType: 'removed',
          rightNum: null,
          rightText: '',
          rightType: 'empty',
        });
      }
    } else if (part.added) {
      additions += lines.length;
      for (const line of lines) {
        rows.push({
          leftNum: null,
          leftText: '',
          leftType: 'empty',
          rightNum: rightLine++,
          rightText: line,
          rightType: 'added',
        });
      }
    } else {
      for (const line of lines) {
        rows.push({
          leftNum: leftLine++,
          leftText: line,
          leftType: 'context',
          rightNum: rightLine++,
          rightText: line,
          rightType: 'context',
        });
      }
    }
    i += 1;
  }

  return { rows, additions, removals };
}

export const ImproveView: React.FC<ImproveViewProps> = ({
  originalCode,
  improve,
  language,
  isDark,
  onCopyCode,
}) => {
  const [viewMode, setViewMode] = useState<'diff' | 'code'>('diff');
  const [copied, setCopied] = useState(false);

  const prismLang = useMemo(
    () => languageToPrismId(language, improve.refactoredCode || originalCode),
    [language, improve.refactoredCode, originalCode]
  );

  const { rows, additions, removals } = useMemo(
    () => buildSideBySideRows(originalCode, improve.refactoredCode),
    [originalCode, improve.refactoredCode]
  );

  const handleCopy = () => {
    onCopyCode(improve.refactoredCode, 'Refactored code');
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar: Diff vs Refactored Code + Stats + Copy */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Refactored code view mode"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1 border border-slate-200 dark:border-slate-700/70"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'diff'}
            onClick={() => setViewMode('diff')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              viewMode === 'diff'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Side-by-side diff</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'code'}
            onClick={() => setViewMode('code')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              viewMode === 'code'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Refactored code</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
            <span className="text-emerald-600 dark:text-emerald-400">+{additions}</span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="text-rose-600 dark:text-rose-400">-{removals}</span>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy code</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Side-by-Side Diff or Refactored Code */}
      {viewMode === 'diff' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0B1120]">
          <div className="overflow-x-auto">
            <div className="min-w-[680px]">
              {/* Column Headers */}
              <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs font-medium text-slate-500 dark:text-slate-400">
                <div className="px-3.5 py-2 border-r border-slate-200 dark:border-slate-800">
                  Original
                </div>
                <div className="px-3.5 py-2">
                  Refactored
                </div>
              </div>

              {/* Diff Rows */}
              <div className="font-mono text-[12.5px] leading-6 max-h-[420px] overflow-y-auto">
                {rows.map((row, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-2 border-b border-slate-100/60 dark:border-slate-800/40 last:border-b-0"
                  >
                    {/* Left (Original) */}
                    <div
                      className={`flex items-stretch border-r border-slate-200 dark:border-slate-800 min-w-0 ${
                        row.leftType === 'removed'
                          ? 'bg-rose-500/10 dark:bg-rose-500/15'
                          : row.leftType === 'empty'
                            ? 'bg-slate-50/70 dark:bg-slate-900/30'
                            : ''
                      }`}
                    >
                      <span className="w-10 shrink-0 select-none px-2 text-right text-[11px] text-slate-400 dark:text-slate-600 tabular-nums border-r border-slate-100 dark:border-slate-800/70">
                        {row.leftNum ?? ''}
                      </span>
                      <span
                        className={`w-5 shrink-0 select-none text-center font-semibold ${
                          row.leftType === 'removed'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        {row.leftType === 'removed' ? '-' : ' '}
                      </span>
                      <pre
                        className={`flex-1 whitespace-pre-wrap break-all pr-3 ${
                          row.leftType === 'removed'
                            ? 'text-rose-900 dark:text-rose-200'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {row.leftText || ' '}
                      </pre>
                    </div>

                    {/* Right (Refactored) */}
                    <div
                      className={`flex items-stretch min-w-0 ${
                        row.rightType === 'added'
                          ? 'bg-emerald-500/10 dark:bg-emerald-500/15'
                          : row.rightType === 'empty'
                            ? 'bg-slate-50/70 dark:bg-slate-900/30'
                            : ''
                      }`}
                    >
                      <span className="w-10 shrink-0 select-none px-2 text-right text-[11px] text-slate-400 dark:text-slate-600 tabular-nums border-r border-slate-100 dark:border-slate-800/70">
                        {row.rightNum ?? ''}
                      </span>
                      <span
                        className={`w-5 shrink-0 select-none text-center font-semibold ${
                          row.rightType === 'added'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        {row.rightType === 'added' ? '+' : ' '}
                      </span>
                      <pre
                        className={`flex-1 whitespace-pre-wrap break-all pr-3 ${
                          row.rightType === 'added'
                            ? 'text-emerald-900 dark:text-emerald-200'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {row.rightText || ' '}
                      </pre>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1120]">
          <div className="overflow-x-auto max-h-[420px] p-3.5 text-[13px] leading-relaxed">
            <Highlight
              theme={isDark ? themes.nightOwl : themes.github}
              code={improve.refactoredCode.replace(/\n$/, '')}
              language={prismLang}
            >
              {({ className, style, tokens, getLineProps, getTokenProps }) => (
                <pre
                  className={`${className} font-mono bg-transparent! m-0! p-0!`}
                  style={{ ...style, backgroundColor: 'transparent' }}
                >
                  {tokens.map((line, i) => (
                    <div key={i} {...getLineProps({ line })} className="table-row">
                      <span className="table-cell select-none pr-4 text-right text-xs text-slate-400 dark:text-slate-600 tabular-nums w-8">
                        {i + 1}
                      </span>
                      <span className="table-cell">
                        {line.map((token, key) => (
                          <span key={key} {...getTokenProps({ token })} />
                        ))}
                      </span>
                    </div>
                  ))}
                </pre>
              )}
            </Highlight>
          </div>
        </div>
      )}

      {/* Changelog */}
      <section aria-label="Refactoring changelog" className="space-y-2.5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Changelog
        </h3>
        {improve.changelog && improve.changelog.length > 0 ? (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-900/40">
            {improve.changelog.map((item, idx) => (
              <li key={idx} className="px-4 py-3 text-sm">
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  {item.title}
                </p>
                <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.reason}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No changes were required — the original code is already clean.
          </p>
        )}
      </section>
    </div>
  );
};
