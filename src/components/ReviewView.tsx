import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  Gauge,
  Info,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { IssueCategory, IssueSeverity, ReviewIssue, ReviewResult } from '../types';
import { parseFirstLineNumber } from '../utils/codeUtils';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ReviewViewProps {
  review: ReviewResult;
  isDark: boolean;
  onJumpToLine?: (line: number) => void;
  selectedIssueIndex?: number | null;
  onSelectIssue?: (issue: ReviewIssue, index: number) => void;
}

const CATEGORIES: IssueCategory[] = [
  'Bugs',
  'Security',
  'Performance',
  'Readability',
  'Best Practices',
];

function getCategoryIcon(category: IssueCategory) {
  switch (category) {
    case 'Bugs':
      return Bug;
    case 'Security':
      return ShieldAlert;
    case 'Performance':
      return Gauge;
    case 'Readability':
      return Eye;
    case 'Best Practices':
      return Sparkles;
  }
}

function getSeverityMeta(severity: IssueSeverity) {
  switch (severity) {
    case 'High':
      return {
        label: 'High',
        icon: AlertOctagon,
        classes:
          'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
      };
    case 'Medium':
      return {
        label: 'Medium',
        icon: AlertTriangle,
        classes:
          'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25',
      };
    case 'Low':
    default:
      return {
        label: 'Low',
        icon: Info,
        classes:
          'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/25',
      };
  }
}

function getScoreColor(score: number): string {
  if (score >= 8) return 'text-emerald-600 dark:text-emerald-400';
  if (score >= 5) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

function getScoreBarColor(score: number): string {
  if (score >= 8) return 'bg-emerald-500';
  if (score >= 5) return 'bg-amber-500';
  return 'bg-rose-500';
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  review,
  isDark,
  onJumpToLine,
  selectedIssueIndex = null,
  onSelectIssue,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const clampedScore = Math.max(0, Math.min(10, Number(review.score) || 0));
  const issues = Array.isArray(review.issues) ? review.issues : [];

  const grouped = CATEGORIES.map((category) => ({
    category,
    items: issues
      .map((issue, originalIndex) => ({ issue, originalIndex }))
      .filter((entry) => entry.issue.category === category),
  })).filter((group) => group.items.length > 0);

  const toggleCategory = (category: string) => {
    setCollapsed((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  return (
    <div className="space-y-6">
      {/* Overall Quality Score Card */}
      <section
        aria-label="Overall code quality score"
        className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/60 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Overall code quality
            </h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className={`text-3xl font-bold tabular-nums tracking-tight ${getScoreColor(clampedScore)}`}>
                {clampedScore % 1 === 0 ? clampedScore.toFixed(0) : clampedScore.toFixed(1)}
              </span>
              <span className="text-sm font-medium text-slate-400 dark:text-slate-500 tabular-nums">
                / 10
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {review.detectedLanguage && (
              <>
                <span>{review.detectedLanguage}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>
              {issues.length} {issues.length === 1 ? 'issue' : 'issues'} found
            </span>
          </div>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-300 ${getScoreBarColor(clampedScore)}`}
            style={{ width: `${(clampedScore / 10) * 100}%` }}
          />
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {review.summary}
        </p>
      </section>

      {/* Empty Issues State */}
      {grouped.length === 0 ? (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-5 flex items-start gap-3.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              Looking good — no issues flagged
            </h4>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              The review did not detect bugs, security risks, or significant readability issues in this snippet.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map(({ category, items }) => {
            const isCollapsed = Boolean(collapsed[category]);
            const CategoryIcon = getCategoryIcon(category);

            return (
              <section
                key={category}
                className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900/40"
              >
                <button
                  type="button"
                  onClick={() => toggleCategory(category)}
                  aria-expanded={!isCollapsed}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left bg-slate-50/80 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CategoryIcon className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {category}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      · {items.length}
                    </span>
                  </div>
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {items.map(({ issue, originalIndex }) => {
                      const sev = getSeverityMeta(issue.severity);
                      const SevIcon = sev.icon;
                      const lineNum = parseFirstLineNumber(issue.line);
                      const isSelected = selectedIssueIndex === originalIndex;
                      const rowTint = isSelected
                        ? 'bg-indigo-500/[0.08] dark:bg-indigo-500/[0.12] ring-1 ring-inset ring-indigo-500/50'
                        : issue.severity === 'High'
                          ? 'bg-rose-500/[0.04] dark:bg-rose-500/[0.06]'
                          : issue.severity === 'Medium'
                            ? 'bg-amber-500/[0.03] dark:bg-amber-500/[0.05]'
                            : '';

                      const handleIssueSelect = () => {
                        if (onSelectIssue) {
                          onSelectIssue(issue, originalIndex);
                        } else if (lineNum && onJumpToLine) {
                          onJumpToLine(lineNum);
                        }
                      };

                      return (
                        <article
                          key={`${category}-${originalIndex}`}
                          onClick={(e) => {
                            const target = e.target as HTMLElement;
                            if (target.closest('button, a, pre, code')) return;
                            handleIssueSelect();
                          }}
                          className={`p-4 space-y-3 transition-colors duration-150 ${
                            onSelectIssue ? 'cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40' : ''
                          } ${rowTint}`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <h4 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                                {issue.title}
                              </h4>
                              {isSelected && (
                                <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                                  · Highlighted in editor
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {lineNum || onSelectIssue ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleIssueSelect();
                                  }}
                                  aria-pressed={isSelected}
                                  title={
                                    isSelected
                                      ? 'Highlighted in editor (click to clear)'
                                      : `Highlight ${issue.line} in editor`
                                  }
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-mono tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                    isSelected
                                      ? 'border-indigo-500 bg-indigo-500 text-white'
                                      : 'border-indigo-500/25 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20'
                                  }`}
                                >
                                  <span>{issue.line}</span>
                                </button>
                              ) : (
                                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {issue.line}
                                </span>
                              )}

                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${sev.classes}`}
                              >
                                <SevIcon className="w-3 h-3" aria-hidden="true" />
                                <span>{sev.label}</span>
                              </span>
                            </div>
                          </div>

                          <div className="space-y-2 text-sm">
                            <div>
                              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                Why it matters
                              </span>
                              <p className="mt-0.5 text-slate-700 dark:text-slate-300 leading-relaxed">
                                {issue.explanation}
                              </p>
                            </div>

                            <div>
                              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                Suggested fix
                              </span>
                              <div className="mt-1">
                                <MarkdownRenderer content={issue.fix} isDark={isDark} />
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
