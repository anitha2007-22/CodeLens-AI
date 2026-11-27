import React, { useEffect, useRef } from 'react';
import { EditorState, Compartment, RangeSetBuilder, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  hoverTooltip,
  keymap,
  lineNumbers,
  placeholder,
  type DecorationSet,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput, StreamLanguage } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { rust } from '@codemirror/lang-rust';
import { php } from '@codemirror/lang-php';
import { sql } from '@codemirror/lang-sql';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { go } from '@codemirror/legacy-modes/mode/go';
import { csharp, c } from '@codemirror/legacy-modes/mode/clike';
import type { CodeLanguage, IssueSeverity, ReviewIssue } from '../types';
import { detectCodeLanguageHeuristic, parseIssueLineNumbers } from '../utils/codeUtils';

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: CodeLanguage;
  isDark: boolean;
  onRunShortcut?: () => void;
  focusLine?: { line: number; trigger: number } | null;
  issues?: ReviewIssue[];
  selectedIssue?: ReviewIssue | null;
}

const SEVERITY_RANK: Record<IssueSeverity, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

function buildLineIssueMap(issues: ReviewIssue[]): Map<number, ReviewIssue[]> {
  const map = new Map<number, ReviewIssue[]>();
  for (const issue of issues) {
    const lineNums = parseIssueLineNumbers(issue.line);
    for (const ln of lineNums) {
      const existing = map.get(ln) || [];
      existing.push(issue);
      map.set(ln, existing);
    }
  }
  return map;
}

function getHighestSeverity(issues: ReviewIssue[]): IssueSeverity {
  let highest: IssueSeverity = 'Low';
  for (const issue of issues) {
    if (SEVERITY_RANK[issue.severity] > SEVERITY_RANK[highest]) {
      highest = issue.severity;
    }
  }
  return highest;
}

class IssueGutterMarker extends GutterMarker {
  severity: IssueSeverity;
  summary: string;
  isSelected: boolean;

  constructor(severity: IssueSeverity, summary: string, isSelected = false) {
    super();
    this.severity = severity;
    this.summary = summary;
    this.isSelected = isSelected;
  }

  toDOM() {
    const el = document.createElement('span');
    el.className = `cm-issue-gutter-marker cm-issue-gutter-${this.severity.toLowerCase()}${
      this.isSelected ? ' cm-issue-gutter-selected' : ''
    }`;
    el.textContent = this.severity === 'High' ? '!' : this.severity === 'Medium' ? '▲' : 'i';
    el.title = this.summary;
    el.setAttribute('aria-label', `${this.severity} issue: ${this.summary}`);
    return el;
  }
}

function createIssueHighlightExtension(
  issues: ReviewIssue[],
  selectedIssue: ReviewIssue | null = null
): Extension {
  if (!issues || issues.length === 0) return [];

  const lineMap = buildLineIssueMap(issues);
  const selectedLines = new Set(
    selectedIssue ? parseIssueLineNumbers(selectedIssue.line) : []
  );

  if (lineMap.size === 0 && selectedLines.size === 0) return [];

  const lineDecorations = EditorView.decorations.compute(['doc'], (state): DecorationSet => {
    const builder = new RangeSetBuilder<Decoration>();
    const totalLines = state.doc.lines;
    const allLines = new Set<number>([...lineMap.keys(), ...selectedLines]);
    const sortedLines = Array.from(allLines)
      .filter((ln) => ln >= 1 && ln <= totalLines)
      .sort((a, b) => a - b);

    for (const ln of sortedLines) {
      const lineIssues = lineMap.get(ln) || [];
      const isSelected = selectedLines.has(ln);
      const severity = isSelected && selectedIssue
        ? selectedIssue.severity
        : lineIssues.length > 0
          ? getHighestSeverity(lineIssues)
          : 'Low';
      const lineInfo = state.doc.line(ln);
      const selectedClass = isSelected
        ? ` cm-issue-line-selected cm-issue-line-selected-${severity.toLowerCase()}`
        : '';

      builder.add(
        lineInfo.from,
        lineInfo.from,
        Decoration.line({
          attributes: {
            class: `cm-issue-line cm-issue-line-${severity.toLowerCase()}${selectedClass}`,
          },
        })
      );
    }
    return builder.finish();
  });

  const issueGutter = gutter({
    class: 'cm-issue-gutter',
    lineMarker: (view, line) => {
      const lineNumber = view.state.doc.lineAt(line.from).number;
      const lineIssues = lineMap.get(lineNumber) || [];
      const isSelected = selectedLines.has(lineNumber);
      if (lineIssues.length === 0 && !isSelected) return null;

      const severity = isSelected && selectedIssue
        ? selectedIssue.severity
        : getHighestSeverity(lineIssues);
      const summary =
        lineIssues.length > 0
          ? lineIssues.map((i) => `[${i.severity}] ${i.title}`).join('\n')
          : `[${selectedIssue?.severity}] ${selectedIssue?.title}`;
      return new IssueGutterMarker(severity, summary, isSelected);
    },
  });

  const issueHoverTooltip = hoverTooltip((view, pos) => {
    const lineObj = view.state.doc.lineAt(pos);
    const lineIssues = lineMap.get(lineObj.number);
    if (!lineIssues || lineIssues.length === 0) return null;

    return {
      pos: lineObj.from,
      end: lineObj.to,
      above: true,
      create: () => {
        const dom = document.createElement('div');
        dom.className = 'cm-issue-tooltip';

        for (const issue of lineIssues) {
          const item = document.createElement('div');
          item.className = 'cm-issue-tooltip-item';

          const header = document.createElement('div');
          header.className = 'cm-issue-tooltip-header';

          const badge = document.createElement('span');
          badge.className = `cm-issue-tooltip-badge cm-issue-tooltip-badge-${issue.severity.toLowerCase()}`;
          badge.textContent = `${issue.severity} · ${issue.category}`;

          const title = document.createElement('strong');
          title.className = 'cm-issue-tooltip-title';
          title.textContent = issue.title;

          header.appendChild(badge);
          header.appendChild(title);

          const desc = document.createElement('p');
          desc.className = 'cm-issue-tooltip-desc';
          desc.textContent = issue.explanation;

          item.appendChild(header);
          item.appendChild(desc);
          dom.appendChild(item);
        }

        return { dom };
      },
    };
  });

  return [lineDecorations, issueGutter, issueHoverTooltip];
}

function getLanguageExtension(language: CodeLanguage, code: string): Extension {
  const resolved = language === 'Auto-detect' ? detectCodeLanguageHeuristic(code) : language;
  switch (resolved) {
    case 'Python':
      return python();
    case 'JavaScript':
      return javascript({ jsx: true });
    case 'TypeScript':
      return javascript({ jsx: true, typescript: true });
    case 'Java':
      return java();
    case 'C':
      return StreamLanguage.define(c);
    case 'C++':
      return cpp();
    case 'C#':
      return StreamLanguage.define(csharp);
    case 'Go':
      return StreamLanguage.define(go);
    case 'Rust':
      return rust();
    case 'PHP':
      return php();
    case 'SQL':
      return sql();
    case 'HTML/CSS':
      return code.trimStart().startsWith('<') ? html() : css();
    default:
      return javascript({ typescript: true });
  }
}

function createBaseTheme(isDark: boolean): Extension {
  return EditorView.theme(
    {
      '&': {
        backgroundColor: isDark ? '#0B1120' : '#FFFFFF',
        color: isDark ? '#E2E8F0' : '#0F172A',
        height: '100%',
      },
      '.cm-content': {
        padding: '14px 0',
        caretColor: '#818CF8',
      },
      '.cm-gutters': {
        backgroundColor: isDark ? '#0B1120' : '#F8FAFC',
        color: isDark ? '#475569' : '#94A3B8',
        borderRight: isDark ? '1px solid rgba(51, 65, 85, 0.5)' : '1px solid #E2E8F0',
        paddingRight: '4px',
        minWidth: '44px',
      },
      '.cm-activeLineGutter': {
        backgroundColor: isDark ? 'rgba(99, 102, 241, 0.12)' : 'rgba(99, 102, 241, 0.08)',
        color: isDark ? '#A5B4FC' : '#4F46E5',
      },
      '.cm-activeLine': {
        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.8)',
      },
      '.cm-selectionBackground, ::selection': {
        backgroundColor: isDark ? 'rgba(99, 102, 241, 0.28) !important' : 'rgba(99, 102, 241, 0.18) !important',
      },
      '.cm-placeholder': {
        color: isDark ? '#64748B' : '#94A3B8',
        fontFamily: 'var(--font-sans)',
      },
      // Issue & bug line highlights
      '.cm-issue-line-high': {
        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16) !important' : 'rgba(239, 68, 68, 0.10) !important',
        boxShadow: 'inset 3px 0 0 #EF4444',
      },
      '.cm-issue-line-high span': {
        textDecoration: 'underline wavy rgba(239, 68, 68, 0.75)',
        textUnderlineOffset: '3px',
      },
      '.cm-issue-line-medium': {
        backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14) !important' : 'rgba(245, 158, 11, 0.10) !important',
        boxShadow: 'inset 3px 0 0 #F59E0B',
      },
      '.cm-issue-line-medium span': {
        textDecoration: 'underline wavy rgba(245, 158, 11, 0.7)',
        textUnderlineOffset: '3px',
      },
      '.cm-issue-line-low': {
        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.11) !important' : 'rgba(14, 165, 233, 0.09) !important',
        boxShadow: 'inset 3px 0 0 #0EA5E9',
      },
      // Selected issue emphasis (distinct high-contrast styling)
      '.cm-issue-line-selected': {
        position: 'relative',
        fontWeight: '500',
      },
      '.cm-issue-line-selected-high': {
        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.28) !important' : 'rgba(239, 68, 68, 0.18) !important',
        boxShadow: 'inset 4px 0 0 #F43F5E, inset 0 1px 0 rgba(244, 63, 94, 0.45), inset 0 -1px 0 rgba(244, 63, 94, 0.45)',
      },
      '.cm-issue-line-selected-medium': {
        backgroundColor: isDark ? 'rgba(245, 158, 11, 0.25) !important' : 'rgba(245, 158, 11, 0.18) !important',
        boxShadow: 'inset 4px 0 0 #F59E0B, inset 0 1px 0 rgba(245, 158, 11, 0.45), inset 0 -1px 0 rgba(245, 158, 11, 0.45)',
      },
      '.cm-issue-line-selected-low': {
        backgroundColor: isDark ? 'rgba(99, 102, 241, 0.26) !important' : 'rgba(99, 102, 241, 0.16) !important',
        boxShadow: 'inset 4px 0 0 #6366F1, inset 0 1px 0 rgba(99, 102, 241, 0.45), inset 0 -1px 0 rgba(99, 102, 241, 0.45)',
      },
      '.cm-issue-gutter-selected': {
        outline: isDark ? '2px solid #A5B4FC' : '2px solid #4F46E5',
        outlineOffset: '1px',
        transform: 'scale(1.12)',
      },
      // Gutter markers
      '.cm-issue-gutter': {
        width: '20px',
        paddingLeft: '4px',
      },
      '.cm-issue-gutter-marker': {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '15px',
        height: '15px',
        borderRadius: '4px',
        fontSize: '10px',
        fontWeight: '700',
        lineHeight: '1',
        cursor: 'help',
        fontFamily: 'var(--font-sans)',
      },
      '.cm-issue-gutter-high': {
        backgroundColor: 'rgba(239, 68, 68, 0.2)',
        color: isDark ? '#FCA5A5' : '#DC2626',
      },
      '.cm-issue-gutter-medium': {
        backgroundColor: 'rgba(245, 158, 11, 0.2)',
        color: isDark ? '#FCD34D' : '#D97706',
        fontSize: '8px',
      },
      '.cm-issue-gutter-low': {
        backgroundColor: 'rgba(56, 189, 248, 0.2)',
        color: isDark ? '#7DD3FC' : '#0284C7',
      },
      // Hover tooltip
      '.cm-tooltip.cm-issue-tooltip': {
        backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
        border: isDark ? '1px solid #334155' : '1px solid #E2E8F0',
        borderRadius: '10px',
        padding: '10px 12px',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3)',
        maxWidth: '360px',
        fontFamily: 'var(--font-sans)',
        color: isDark ? '#E2E8F0' : '#0F172A',
        zIndex: '40',
      },
      '.cm-issue-tooltip-item + .cm-issue-tooltip-item': {
        marginTop: '8px',
        paddingTop: '8px',
        borderTop: isDark ? '1px solid #334155' : '1px solid #E2E8F0',
      },
      '.cm-issue-tooltip-header': {
        display: 'flex',
        flexDirection: 'column',
        gap: '3px',
      },
      '.cm-issue-tooltip-badge': {
        fontSize: '11px',
        fontWeight: '600',
      },
      '.cm-issue-tooltip-badge-high': {
        color: isDark ? '#FCA5A5' : '#DC2626',
      },
      '.cm-issue-tooltip-badge-medium': {
        color: isDark ? '#FCD34D' : '#D97706',
      },
      '.cm-issue-tooltip-badge-low': {
        color: isDark ? '#7DD3FC' : '#0284C7',
      },
      '.cm-issue-tooltip-title': {
        fontSize: '12.5px',
        fontWeight: '600',
      },
      '.cm-issue-tooltip-desc': {
        margin: '4px 0 0',
        fontSize: '12px',
        lineHeight: '1.45',
        color: isDark ? '#CBD5E1' : '#475569',
      },
    },
    { dark: isDark }
  );
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  language,
  isDark,
  onRunShortcut,
  focusLine,
  issues = [],
  selectedIssue = null,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartment = useRef(new Compartment());
  const themeCompartment = useRef(new Compartment());
  const issuesCompartment = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRunShortcut);

  onChangeRef.current = onChange;
  onRunRef.current = onRunShortcut;

  useEffect(() => {
    if (!hostRef.current) return;

    const runKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          onRunRef.current?.();
          return true;
        },
      },
    ]);

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        issuesCompartment.current.of(createIssueHighlightExtension(issues, selectedIssue)),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        indentOnInput(),
        bracketMatching(),
        runKeymap,
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        placeholder('Paste or upload your code here... (Ctrl/Cmd + Enter to analyze)'),
        EditorView.contentAttributes.of({ 'aria-label': 'Code input editor' }),
        langCompartment.current.of(getLanguageExtension(language, value)),
        themeCompartment.current.of(isDark ? [oneDark, createBaseTheme(true)] : [createBaseTheme(false)]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Intentionally initialize once and reconfigure compartments dynamically
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value updates (e.g., Clear, Paste, Upload, History reopen, Sample)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  // Reconfigure language highlighting
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: langCompartment.current.reconfigure(getLanguageExtension(language, value)),
    });
  }, [language, value]);

  // Reconfigure dark/light theme
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartment.current.reconfigure(
        isDark ? [oneDark, createBaseTheme(true)] : [createBaseTheme(false)]
      ),
    });
  }, [isDark]);

  // Reconfigure inline bug/error highlights when Review issues or selected issue change
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: issuesCompartment.current.reconfigure(
        createIssueHighlightExtension(issues, selectedIssue)
      ),
    });
  }, [issues, selectedIssue]);

  // Scroll to target line without overwriting highlight styling with text selection
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !focusLine) return;
    const docLines = view.state.doc.lines;
    const targetLine = Math.min(Math.max(1, focusLine.line), docLines);
    const lineInfo = view.state.doc.line(targetLine);
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    });
  }, [focusLine]);

  return (
    <div
      ref={hostRef}
      className="h-full w-full overflow-hidden rounded-b-xl focus-within:ring-1 focus-within:ring-indigo-500/40"
    />
  );
};
