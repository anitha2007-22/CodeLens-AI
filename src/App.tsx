import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignLeft,
  BookOpen,
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  FileCode2,
  FileText,
  FlaskConical,
  History,
  Loader2,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  AnalysisMode,
  ChatMessage,
  CodeLanguage,
  ExecutionResult,
  ExplanationLevel,
  HistoryItem,
  ImproveResult,
  OutputLanguage,
  PrimaryMode,
  ReviewIssue,
  ReviewResult,
  ToastItem,
} from './types';
import {
  CODE_LANGUAGES,
  MAX_CODE_CHARS,
  OUTPUT_LANGUAGES,
  SAMPLE_CODE_SNIPPETS,
  extractSnippetTitle,
  improveToMarkdown,
  parseFirstLineNumber,
  reviewToMarkdown,
} from './utils/codeUtils';
import { formatUserCode } from './utils/formatCode';
import { executeUserCode } from './utils/codeRunner';
import { CodeEditor } from './components/CodeEditor';
import { ConsoleOutput } from './components/ConsoleOutput';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import { ReviewView } from './components/ReviewView';
import { ImproveView } from './components/ImproveView';
import { FollowUpChat } from './components/FollowUpChat';
import { HistoryDrawer } from './components/HistoryDrawer';
import { ToastContainer } from './components/ToastContainer';

const HISTORY_STORAGE_KEY = 'codelens_history_v1';
const THEME_STORAGE_KEY = 'codelens_theme';
const MAX_HISTORY_ITEMS = 10;

interface ModeCacheEntry {
  markdown: string;
  review: ReviewResult | null;
  improve: ImproveResult | null;
}

const PRIMARY_TABS: Array<{ id: PrimaryMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'explain', label: 'Explain', icon: BookOpen },
  { id: 'review', label: 'Review', icon: ShieldCheck },
  { id: 'improve', label: 'Improve', icon: Wand2 },
];

const LEVELS: ExplanationLevel[] = ['Beginner', 'Intermediate', 'Expert'];

function createId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
  // Theme state (Dark by default)
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [isDark]);

  // Input & options state
  const [code, setCode] = useState<string>('');
  const [language, setLanguage] = useState<CodeLanguage>('Auto-detect');
  const [level, setLevel] = useState<ExplanationLevel>('Intermediate');
  const [outputLanguage, setOutputLanguage] = useState<OutputLanguage>('English');
  const [activeMode, setActiveMode] = useState<AnalysisMode>('explain');
  const [sampleIndex, setSampleIndex] = useState<number>(0);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [focusLine, setFocusLine] = useState<{ line: number; trigger: number } | null>(null);
  const [selectedIssueIndex, setSelectedIssueIndex] = useState<number | null>(null);

  // Results state (cached per mode for current code session)
  const [resultsByMode, setResultsByMode] = useState<Partial<Record<AnalysisMode, ModeCacheEntry>>>({});
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [streamingChars, setStreamingChars] = useState<number>(0);
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [lastRequestedMode, setLastRequestedMode] = useState<AnalysisMode>('explain');

  // Follow-up chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatStreaming, setIsChatStreaming] = useState<boolean>(false);

  // History state
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ITEMS) : [];
    } catch {
      return [];
    }
  });
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);

  // Toasts & UI indicators
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [copiedFull, setCopiedFull] = useState<boolean>(false);
  const [isFormatting, setIsFormatting] = useState<boolean>(false);

  // Code execution console state
  const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(false);
  const [isRunningCode, setIsRunningCode] = useState<boolean>(false);
  const [runStatusMessage, setRunStatusMessage] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<ExecutionResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const activeHistoryIdRef = useRef<string | null>(null);

  const addToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = createId();
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist history to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(historyItems.slice(0, MAX_HISTORY_ITEMS)));
    } catch {
      // Ignore quota errors
    }
  }, [historyItems]);

  const saveToHistory = useCallback(
    (entry: {
      code: string;
      language: CodeLanguage;
      level: ExplanationLevel;
      outputLanguage: OutputLanguage;
      mode: AnalysisMode;
      markdownResult: string;
      reviewResult: ReviewResult | null;
      improveResult: ImproveResult | null;
      chatMessages: ChatMessage[];
    }) => {
      const item: HistoryItem = {
        id: createId(),
        title: extractSnippetTitle(entry.code, entry.language),
        createdAt: Date.now(),
        ...entry,
      };
      activeHistoryIdRef.current = item.id;
      setHistoryItems((prev) => [item, ...prev].slice(0, MAX_HISTORY_ITEMS));
    },
    []
  );

  // Sync follow-up chat messages back to the active history entry once streaming finishes
  useEffect(() => {
    const activeId = activeHistoryIdRef.current;
    if (!activeId || isChatStreaming || chatMessages.length === 0) return;
    setHistoryItems((prev) =>
      prev.map((item) => (item.id === activeId ? { ...item, chatMessages } : item))
    );
  }, [chatMessages, isChatStreaming]);

  // Computed metrics
  const charCount = code.length;
  const lineCount = useMemo(() => (code ? code.split('\n').length : 0), [code]);
  const isOverLimit = charCount > MAX_CODE_CHARS;

  const currentResult = resultsByMode[activeMode];
  const hasCurrentResult = Boolean(
    currentResult &&
      (currentResult.markdown.trim() || currentResult.review || currentResult.improve)
  );

  const reviewIssues = useMemo(
    () => resultsByMode.review?.review?.issues ?? [],
    [resultsByMode.review]
  );

  const selectedIssue = useMemo(
    () => (selectedIssueIndex !== null ? reviewIssues[selectedIssueIndex] ?? null : null),
    [reviewIssues, selectedIssueIndex]
  );

  const issueCounts = useMemo(() => {
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const issue of reviewIssues) {
      if (issue.severity === 'High') high += 1;
      else if (issue.severity === 'Medium') medium += 1;
      else low += 1;
    }
    const firstIssueLine = reviewIssues
      .map((i) => parseFirstLineNumber(i.line))
      .find((n): n is number => n !== null);
    return { high, medium, low, firstIssueLine };
  }, [reviewIssues]);

  // Convert current result to markdown for Copy / Download / Follow-up context
  const getExportableMarkdown = useCallback(
    (mode: AnalysisMode, result: ModeCacheEntry | undefined): string => {
      if (!result) return '';
      if (mode === 'review' && result.review) {
        return reviewToMarkdown(result.review);
      }
      if (mode === 'improve' && result.improve) {
        return improveToMarkdown(result.improve, language, code);
      }
      return result.markdown;
    },
    [code, language]
  );

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      setCode(nextCode);
      if (validationError && nextCode.trim().length > 0 && nextCode.length <= MAX_CODE_CHARS) {
        setValidationError(null);
      }
    },
    [validationError]
  );

  // Run analysis via SSE
  const runAnalysis = useCallback(
    async (targetMode?: AnalysisMode) => {
      const modeToRun = targetMode ?? (activeMode === 'tests' || activeMode === 'docs' ? 'explain' : activeMode);

      if (!code.trim()) {
        setValidationError('Please enter, paste, or upload some code to analyze.');
        addToast('error', 'Input is empty. Add code or try a sample snippet.');
        return;
      }
      if (code.length > MAX_CODE_CHARS) {
        const msg = `Your code is ${code.length.toLocaleString()} characters. Please keep it under ${MAX_CODE_CHARS.toLocaleString()} characters.`;
        setValidationError(msg);
        addToast('error', msg);
        return;
      }

      // Cancel any ongoing requests
      analyzeAbortRef.current?.abort();
      const controller = new AbortController();
      analyzeAbortRef.current = controller;

      setValidationError(null);
      setAnalysisError(null);
      setSelectedIssueIndex(null);
      setActiveMode(modeToRun);
      setLastRequestedMode(modeToRun);
      setIsAnalyzing(true);
      setStreamingChars(0);
      setStreamStatus(null);
      setChatMessages([]);
      setResultsByMode((prev) => ({
        ...prev,
        [modeToRun]: { markdown: '', review: null, improve: null },
      }));

      let accumulatedMd = '';
      let finalReview: ReviewResult | null = null;
      let finalImprove: ImproveResult | null = null;
      let receivedError = false;

      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            code,
            mode: modeToRun,
            language,
            level,
            outputLanguage,
          }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Request failed (${res.status})`);
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error('Unable to read streaming response.');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const evt of events) {
            const line = evt.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;

            try {
              const payload = JSON.parse(line.slice(6));
              if (payload.type === 'chunk' && typeof payload.text === 'string') {
                setStreamStatus(null);
                accumulatedMd += payload.text;
                setResultsByMode((prev) => ({
                  ...prev,
                  [modeToRun]: { markdown: accumulatedMd, review: null, improve: null },
                }));
              } else if (payload.type === 'progress' && typeof payload.chars === 'number') {
                setStreamStatus(null);
                setStreamingChars(payload.chars);
              } else if (payload.type === 'status' && typeof payload.message === 'string') {
                setStreamStatus(payload.message);
              } else if (payload.type === 'structured' && payload.data) {
                if (modeToRun === 'review') {
                  finalReview = payload.data as ReviewResult;
                  setResultsByMode((prev) => ({
                    ...prev,
                    review: { markdown: '', review: finalReview, improve: null },
                  }));
                } else if (modeToRun === 'improve') {
                  finalImprove = payload.data as ImproveResult;
                  setResultsByMode((prev) => ({
                    ...prev,
                    improve: { markdown: '', review: null, improve: finalImprove },
                  }));
                }
              } else if (payload.type === 'error') {
                receivedError = true;
                throw new Error(payload.message || 'Analysis failed.');
              }
            } catch (parseErr) {
              if (receivedError) throw parseErr;
            }
          }
        }

        if (!receivedError && (accumulatedMd.trim() || finalReview || finalImprove)) {
          saveToHistory({
            code,
            language,
            level,
            outputLanguage,
            mode: modeToRun,
            markdownResult: accumulatedMd,
            reviewResult: finalReview,
            improveResult: finalImprove,
            chatMessages: [],
          });
        } else if (!receivedError) {
          throw new Error('No response was received from the AI service. Please try again.');
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          addToast('info', 'Analysis stopped.');
        } else {
          const msg = err instanceof Error ? err.message : 'Something went wrong.';
          setAnalysisError(msg);
          addToast('error', msg);
        }
      } finally {
        setIsAnalyzing(false);
        analyzeAbortRef.current = null;
      }
    },
    [activeMode, addToast, code, language, level, outputLanguage, saveToHistory]
  );

  const handleStopAnalysis = useCallback(() => {
    analyzeAbortRef.current?.abort();
  }, []);

  // Follow-up chat handler
  const handleSendChat = useCallback(
    async (question: string) => {
      if (!code.trim()) return;

      chatAbortRef.current?.abort();
      const controller = new AbortController();
      chatAbortRef.current = controller;

      const userMsg: ChatMessage = {
        id: createId(),
        role: 'user',
        content: question,
        timestamp: Date.now(),
      };
      const assistantMsgId = createId();
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
      };

      const historySnapshot = [...chatMessages, userMsg];
      setChatMessages([...historySnapshot, assistantPlaceholder]);
      setIsChatStreaming(true);

      const previousAnalysis = getExportableMarkdown(activeMode, resultsByMode[activeMode]);

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            code,
            language,
            level,
            outputLanguage,
            previousAnalysis,
            history: chatMessages.map((m) => ({ role: m.role, content: m.content })),
            question,
          }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Chat request failed (${res.status})`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('Unable to read chat stream.');

        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        let receivedError = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const evt of events) {
            const line = evt.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;

            try {
              const payload = JSON.parse(line.slice(6));
              if (payload.type === 'chunk' && typeof payload.text === 'string') {
                accumulated += payload.text;
                setChatMessages((prev) =>
                  prev.map((m) => (m.id === assistantMsgId ? { ...m, content: accumulated } : m))
                );
              } else if (payload.type === 'error') {
                receivedError = true;
                throw new Error(payload.message || 'Follow-up request failed.');
              }
            } catch (parseErr) {
              if (receivedError) throw parseErr;
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          addToast('info', 'Response stopped.');
        } else {
          const msg = err instanceof Error ? err.message : 'Unable to answer follow-up question.';
          addToast('error', msg);
          setChatMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId && !m.content
                ? { ...m, content: `_${msg}_` }
                : m
            )
          );
        }
      } finally {
        setIsChatStreaming(false);
        chatAbortRef.current = null;
      }
    },
    [
      activeMode,
      addToast,
      chatMessages,
      code,
      getExportableMarkdown,
      language,
      level,
      outputLanguage,
      resultsByMode,
    ]
  );

  // Input action handlers
  const handleTrySample = () => {
    const sample = SAMPLE_CODE_SNIPPETS[sampleIndex % SAMPLE_CODE_SNIPPETS.length];
    setSampleIndex((i) => (i + 1) % SAMPLE_CODE_SNIPPETS.length);
    setCode(sample.code);
    setLanguage(sample.language);
    setValidationError(null);
    setAnalysisError(null);
    setSelectedIssueIndex(null);
    setResultsByMode({});
    setChatMessages([]);
    addToast('info', `Loaded sample: ${sample.label}`);
  };

  const handleClear = () => {
    analyzeAbortRef.current?.abort();
    chatAbortRef.current?.abort();
    setCode('');
    setValidationError(null);
    setAnalysisError(null);
    setSelectedIssueIndex(null);
    setResultsByMode({});
    setChatMessages([]);
    setRunResult(null);
    setRunError(null);
    setIsConsoleOpen(false);
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        addToast('info', 'Clipboard is empty.');
        return;
      }
      setCode(text);
      setValidationError(null);
      setSelectedIssueIndex(null);
      setResultsByMode({});
      setChatMessages([]);
      addToast('success', 'Pasted code from clipboard.');
    } catch {
      addToast('error', 'Clipboard access was denied. Use Ctrl/Cmd + V inside the editor.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) {
      addToast('error', 'File is too large. Please upload a source file under 500 KB.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setCode(text);
      setValidationError(null);
      setResultsByMode({});
      setChatMessages([]);

      const ext = file.name.split('.').pop()?.toLowerCase();
      const extMap: Record<string, CodeLanguage> = {
        py: 'Python',
        js: 'JavaScript',
        jsx: 'JavaScript',
        ts: 'TypeScript',
        tsx: 'TypeScript',
        java: 'Java',
        c: 'C',
        h: 'C',
        cpp: 'C++',
        cc: 'C++',
        hpp: 'C++',
        cs: 'C#',
        go: 'Go',
        rs: 'Rust',
        php: 'PHP',
        sql: 'SQL',
        html: 'HTML/CSS',
        css: 'HTML/CSS',
      };
      if (ext && extMap[ext]) {
        setLanguage(extMap[ext]);
      } else {
        setLanguage('Auto-detect');
      }
      addToast('success', `Loaded ${file.name}`);
    };
    reader.onerror = () => {
      addToast('error', 'Failed to read the selected file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      addToast('success', `${label} copied to clipboard.`);
    } catch {
      addToast('error', 'Failed to copy to clipboard.');
    }
  };

  const handleCopyFullResult = async () => {
    const md = getExportableMarkdown(activeMode, currentResult);
    if (!md) return;
    await handleCopyText(md, 'Full result');
    setCopiedFull(true);
    window.setTimeout(() => setCopiedFull(false), 1800);
  };

  const handleDownloadMarkdown = () => {
    const md = getExportableMarkdown(activeMode, currentResult);
    if (!md) return;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codelens-${activeMode}-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addToast('success', 'Downloaded analysis as Markdown (.md).');
  };

  const handleSelectHistory = (item: HistoryItem) => {
    analyzeAbortRef.current?.abort();
    activeHistoryIdRef.current = item.id;
    setCode(item.code);
    setLanguage(item.language);
    setLevel(item.level);
    setOutputLanguage(item.outputLanguage);
    setActiveMode(item.mode);
    setAnalysisError(null);
    setValidationError(null);
    setSelectedIssueIndex(null);
    setResultsByMode({
      [item.mode]: {
        markdown: item.markdownResult,
        review: item.reviewResult,
        improve: item.improveResult,
      },
    });
    setChatMessages(item.chatMessages || []);
    addToast('info', 'Restored analysis from history.');
  };

  const handleDeleteHistory = (id: string) => {
    setHistoryItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearHistory = () => {
    setHistoryItems([]);
    addToast('info', 'Cleared analysis history.');
  };

  const handleJumpToLine = (line: number) => {
    setFocusLine({ line, trigger: Date.now() });
  };

  const handleSelectIssue = (issue: ReviewIssue, index: number) => {
    if (selectedIssueIndex === index) {
      setSelectedIssueIndex(null);
      return;
    }
    setSelectedIssueIndex(index);
    const firstLine = parseFirstLineNumber(issue.line);
    if (firstLine) {
      handleJumpToLine(firstLine);
    }
  };

  const handleFormatCode = async () => {
    if (!code.trim() || isFormatting) return;
    setIsFormatting(true);
    try {
      const { formatted, engine } = await formatUserCode(code, language);
      if (formatted === code) {
        addToast('info', 'Code is already cleanly formatted.');
      } else {
        setCode(formatted);
        setValidationError(null);
        addToast('success', `Formatted code (${engine}).`);
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Syntax error in code.';
      const firstLine = raw.split('\n')[0];
      addToast('error', `Could not format code: ${firstLine}`);
    } finally {
      setIsFormatting(false);
    }
  };

  const handleRunCode = async () => {
    if (!code.trim()) {
      setValidationError('Please enter, paste, or upload some code to run.');
      addToast('error', 'Input is empty. Add code or try a sample snippet.');
      return;
    }
    if (code.length > MAX_CODE_CHARS) {
      const msg = `Your code is ${code.length.toLocaleString()} characters. Please keep it under ${MAX_CODE_CHARS.toLocaleString()} characters.`;
      setValidationError(msg);
      addToast('error', msg);
      return;
    }

    setValidationError(null);
    setIsConsoleOpen(true);
    setIsRunningCode(true);
    setRunError(null);
    setRunStatusMessage('Preparing sandbox...');

    try {
      const res = await executeUserCode(code, language, (msg) => setRunStatusMessage(msg));
      setRunResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution failed.';
      setRunError(msg);
      addToast('error', msg);
    } finally {
      setIsRunningCode(false);
      setRunStatusMessage(null);
    }
  };

  const activePrimaryMode: PrimaryMode | null =
    activeMode === 'explain' || activeMode === 'review' || activeMode === 'improve'
      ? activeMode
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0F172A] dark:text-slate-100 transition-colors duration-200">
      {/* Top Navbar (Clean 3-zone layout) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0F172A]/85 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg py-1"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-sm">
              <Code2 className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              CodeLens
            </span>
          </a>

          {/* Right Controls: Theme Toggle & History */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {isDark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              aria-label="Open analysis history"
              title="View last 10 analyses"
              className="inline-flex items-center gap-2 h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1E293B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <History className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" aria-hidden="true" />
              <span>History</span>
              {historyItems.length > 0 && (
                <span className="text-slate-400 dark:text-slate-400 tabular-nums">
                  ({historyItems.length})
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-8 flex flex-col gap-5">
        {/* Hero Quote: shown ONLY when the editor is empty */}
        {code.trim().length === 0 && (
          <section className="text-center py-2 sm:py-3">
            <blockquote className="max-w-3xl mx-auto">
              <h1 className="font-quote italic text-2xl sm:text-3xl font-medium tracking-tight text-slate-900 dark:text-white text-balance">
                &ldquo;Make it work, make it right, make it fast.&rdquo;
              </h1>
              <footer className="mt-1.5 text-xs font-medium tracking-wide uppercase text-slate-500 dark:text-slate-400">
                — Kent Beck
              </footer>
            </blockquote>
          </section>
        )}

        {/* Two-Column Split Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch flex-1">
          {/* LEFT PANEL: Input & Options */}
          <section
            aria-label="Code input panel"
            className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1E293B] shadow-sm overflow-hidden"
          >
            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/40">
              <div className="flex items-center gap-2">
                <label htmlFor="code-language-select" className="sr-only">
                  Programming language
                </label>
                <select
                  id="code-language-select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as CodeLanguage)}
                  className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
                >
                  {CODE_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".py,.js,.jsx,.ts,.tsx,.java,.c,.h,.cpp,.cc,.hpp,.cs,.go,.rs,.php,.sql,.html,.css,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                  aria-hidden="true"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload source file"
                  aria-label="Upload source file"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Upload</span>
                </button>

                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  title="Paste from clipboard"
                  aria-label="Paste from clipboard"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Paste</span>
                </button>

                <button
                  type="button"
                  onClick={handleFormatCode}
                  disabled={!code.trim() || isFormatting}
                  title="Format and indent code"
                  aria-label="Format code"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  {isFormatting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <AlignLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Format Code</span>
                </button>

                <button
                  type="button"
                  onClick={handleTrySample}
                  title="Load a sample code snippet"
                  aria-label="Try sample code"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Try sample code</span>
                </button>

                <button
                  type="button"
                  onClick={handleClear}
                  disabled={!code}
                  title="Clear editor"
                  aria-label="Clear code"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 disabled:pointer-events-none transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              </div>
            </div>

            {/* Inline Diagnostic Summary Strip when Review finds issues */}
            {reviewIssues.length > 0 && (
              <div
                aria-label="Highlighted code issues summary"
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-700/80 bg-rose-500/[0.04] dark:bg-rose-500/[0.06] text-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    Highlighted issues
                  </span>
                  {issueCounts.high > 0 && (
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      {issueCounts.high} High
                    </span>
                  )}
                  {issueCounts.medium > 0 && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      {issueCounts.medium} Medium
                    </span>
                  )}
                  {issueCounts.low > 0 && (
                    <span className="text-sky-700 dark:text-sky-400 font-medium">
                      {issueCounts.low} Low
                    </span>
                  )}
                  <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
                    · Hover highlighted lines for details
                  </span>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {selectedIssue ? (
                    <>
                      <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 truncate max-w-[200px]">
                        Focused: {selectedIssue.line}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedIssueIndex(null)}
                        className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
                      >
                        Clear focus
                      </button>
                    </>
                  ) : (
                    issueCounts.firstIssueLine && (
                      <button
                        type="button"
                        onClick={() => handleJumpToLine(issueCounts.firstIssueLine!)}
                        className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
                      >
                        Jump to line {issueCounts.firstIssueLine}
                      </button>
                    )
                  )}
                </div>
              </div>
            )}

            {/* CodeMirror 6 Editor */}
            <div
              className={`relative flex-1 ${
                isConsoleOpen ? 'h-[260px] sm:h-[300px] lg:h-[320px]' : 'h-[340px] sm:h-[400px] lg:h-[460px]'
              }`}
            >
              <CodeEditor
                value={code}
                onChange={handleCodeChange}
                language={language}
                isDark={isDark}
                onRunShortcut={() => runAnalysis()}
                focusLine={focusLine}
                issues={reviewIssues}
                selectedIssue={selectedIssue}
              />
            </div>

            {/* Integrated Run Output Console */}
            {isConsoleOpen && (
              <ConsoleOutput
                result={runResult}
                isRunning={isRunningCode}
                statusMessage={runStatusMessage}
                error={runError}
                onRerun={handleRunCode}
                onClose={() => setIsConsoleOpen(false)}
              />
            )}

            {/* Validation Message */}
            {(validationError || isOverLimit) && (
              <div
                role="alert"
                className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-700 dark:text-amber-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {validationError ||
                    `Code exceeds the ${MAX_CODE_CHARS.toLocaleString()} character limit. Please shorten your snippet.`}
                </span>
              </div>
            )}

            {/* Options & Counter Bar */}
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-900/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Explanation Level Toggle */}
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Depth
                  </span>
                  <div
                    role="group"
                    aria-label="Explanation depth level"
                    className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-[#0F172A] p-0.5 border border-slate-200 dark:border-slate-700/80"
                  >
                    {LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setLevel(lvl)}
                        aria-pressed={level === lvl}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                          level === lvl
                            ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Output Language Selector */}
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="output-language-select"
                    className="text-xs font-medium text-slate-500 dark:text-slate-400"
                  >
                    Output
                  </label>
                  <select
                    id="output-language-select"
                    value={outputLanguage}
                    onChange={(e) => setOutputLanguage(e.target.value as OutputLanguage)}
                    className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
                  >
                    {OUTPUT_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Character & Line Counter */}
                <div
                  className={`text-xs font-mono tabular-nums ${
                    isOverLimit
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span>{lineCount} {lineCount === 1 ? 'line' : 'lines'}</span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    {charCount.toLocaleString()} / {MAX_CODE_CHARS.toLocaleString()} chars
                  </span>
                </div>
              </div>

              {/* Primary CTA + Extra Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => runAnalysis('tests')}
                    disabled={isAnalyzing}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 dark:hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-300 disabled:opacity-50 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Generate unit tests</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAnalysis('docs')}
                    disabled={isAnalyzing}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 dark:hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-300 disabled:opacity-50 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add comments/docstrings</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={handleRunCode}
                    disabled={isRunningCode}
                    title="Run code and view output"
                    aria-label="Run code"
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-sm font-semibold text-emerald-700 dark:text-emerald-300 disabled:opacity-50 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    {isRunningCode ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    )}
                    <span>Run</span>
                  </button>

                  {isAnalyzing ? (
                    <button
                      type="button"
                      onClick={handleStopAnalysis}
                      className="inline-flex items-center gap-2 h-10 px-5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => runAnalysis()}
                      title="Analyze code (Ctrl/Cmd + Enter)"
                      className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-600 hover:to-violet-600 text-sm font-semibold text-white shadow-sm hover:shadow transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1E293B]"
                    >
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>Analyze</span>
                      <kbd className="hidden xl:inline-block rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-mono font-normal text-white/90">
                        ⌘↵
                      </kbd>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT PANEL: Output & Follow-Up Chat */}
          <section
            aria-label="Analysis results panel"
            className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1E293B] shadow-sm overflow-hidden"
          >
            {/* Output Header: Mode Tabs + Export Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/40">
              {/* Desktop Mode Switcher */}
              <div className="flex items-center gap-2 min-w-0">
                <div
                  role="tablist"
                  aria-label="Analysis modes"
                  className="hidden md:inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-[#0F172A] p-1 border border-slate-200 dark:border-slate-700/80"
                >
                  {PRIMARY_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const selected = activePrimaryMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => {
                          setAnalysisError(null);
                          setActiveMode(tab.id);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                          selected
                            ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Label when viewing extra modes (tests / docs) or on mobile */}
                {(activeMode === 'tests' || activeMode === 'docs') && (
                  <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                    {activeMode === 'tests' ? 'Unit Tests' : 'Comments & Docstrings'}
                  </span>
                )}
                {activePrimaryMode && (
                  <span className="md:hidden text-xs font-semibold text-slate-900 dark:text-white capitalize">
                    {activePrimaryMode}
                  </span>
                )}
              </div>

              {/* Copy Full Result & Download .md */}
              <div className="flex items-center gap-1.5 shrink-0">
                {isAnalyzing && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 pr-1.5 whitespace-nowrap">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Streaming</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleCopyFullResult}
                  disabled={!hasCurrentResult}
                  title="Copy full result"
                  aria-label="Copy full result"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  {copiedFull ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                      <span className="hidden sm:inline">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Copy all</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  disabled={!hasCurrentResult}
                  title="Download result as .md"
                  aria-label="Download result as Markdown file"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">.md</span>
                </button>
              </div>
            </div>

            {/* Output Content Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 min-h-[420px] lg:max-h-[650px]">
              {/* Error Banner */}
              {analysisError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                        Analysis could not be completed
                      </h3>
                      <p className="mt-0.5 text-xs text-rose-600 dark:text-rose-300/90 leading-relaxed">
                        {analysisError}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAnalysis(lastRequestedMode)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs font-medium text-white transition-colors shrink-0 self-start sm:self-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {/* Skeleton Loader (when waiting for first chunk or structured JSON) */}
              {isAnalyzing && !hasCurrentResult && (
                <div className="space-y-4 py-2" aria-label="Analyzing code">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {streamStatus ||
                        (activeMode === 'review'
                          ? 'Reviewing code for bugs, security, and readability...'
                          : activeMode === 'improve'
                            ? 'Refactoring code and generating diff...'
                            : 'Analyzing code...')}
                    </span>
                    {streamingChars > 0 && (
                      <span className="font-mono tabular-nums">{streamingChars} chars</span>
                    )}
                  </div>
                  <div className="space-y-3 animate-pulse">
                    <div className="h-5 w-1/3 rounded-md bg-slate-200 dark:bg-slate-800" />
                    <div className="h-4 w-full rounded-md bg-slate-200/80 dark:bg-slate-800/80" />
                    <div className="h-4 w-5/6 rounded-md bg-slate-200/80 dark:bg-slate-800/80" />
                    <div className="h-28 w-full rounded-xl bg-slate-200/60 dark:bg-slate-800/60 mt-4" />
                    <div className="h-4 w-2/3 rounded-md bg-slate-200/80 dark:bg-slate-800/80" />
                    <div className="h-4 w-3/4 rounded-md bg-slate-200/80 dark:bg-slate-800/80" />
                  </div>
                </div>
              )}

              {/* Empty State */}
              {!isAnalyzing && !hasCurrentResult && !analysisError && (
                <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center px-4 py-10">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-500 dark:text-indigo-400 mb-4 border border-indigo-500/20">
                    {activeMode === 'review' ? (
                      <ShieldCheck className="w-6 h-6" aria-hidden="true" />
                    ) : activeMode === 'improve' ? (
                      <Wand2 className="w-6 h-6" aria-hidden="true" />
                    ) : (
                      <BookOpen className="w-6 h-6" aria-hidden="true" />
                    )}
                  </div>

                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {activeMode === 'review'
                      ? 'Ready to review your code'
                      : activeMode === 'improve'
                        ? 'Ready to refactor and compare'
                        : activeMode === 'tests'
                          ? 'Ready to generate unit tests'
                          : activeMode === 'docs'
                            ? 'Ready to document your code'
                            : 'Ready to explain your code'}
                  </h2>

                  <p className="mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    {activeMode === 'review'
                      ? 'Get an overall quality score out of 10 with categorized bugs, security checks, and concrete fixes.'
                      : activeMode === 'improve'
                        ? 'Receive cleaner refactored code, a side-by-side diff, and a clear changelog of improvements.'
                        : 'Paste or upload your code on the left, choose your depth level, and click Analyze.'}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    {code.trim() ? (
                      <button
                        type="button"
                        onClick={() => runAnalysis(activeMode)}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-600 hover:to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          Run {activeMode === 'review' ? 'Review' : activeMode === 'improve' ? 'Improve' : 'Explain'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleTrySample}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-indigo-400 dark:hover:border-indigo-500 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <FileCode2 className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" aria-hidden="true" />
                        <span>Load sample code</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Rendered Results */}
              {hasCurrentResult && (
                <div>
                  {activeMode === 'review' && currentResult?.review ? (
                    <ReviewView
                      review={currentResult.review}
                      isDark={isDark}
                      onJumpToLine={handleJumpToLine}
                      selectedIssueIndex={selectedIssueIndex}
                      onSelectIssue={handleSelectIssue}
                    />
                  ) : activeMode === 'improve' && currentResult?.improve ? (
                    <ImproveView
                      originalCode={code}
                      improve={currentResult.improve}
                      language={language}
                      isDark={isDark}
                      onCopyCode={handleCopyText}
                    />
                  ) : (
                    <MarkdownRenderer content={currentResult?.markdown || ''} isDark={isDark} />
                  )}

                  {/* Follow-up Chat */}
                  {!isAnalyzing && (
                    <FollowUpChat
                      messages={chatMessages}
                      isStreaming={isChatStreaming}
                      isDark={isDark}
                      onSend={handleSendChat}
                      onStop={() => chatAbortRef.current?.abort()}
                    />
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Mobile Sticky Bottom Mode Switcher (<= 15% mobile viewport height) */}
      <nav
        aria-label="Mobile analysis modes"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md px-3 py-2"
      >
        <div className="grid grid-cols-3 gap-1.5 max-w-md mx-auto">
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activePrimaryMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAnalysisError(null);
                  setActiveMode(tab.id);
                }}
                aria-pressed={selected}
                className={`flex items-center justify-center gap-1.5 h-10 rounded-xl text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  selected
                    ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 py-4 px-4 text-center text-xs text-slate-500 dark:text-slate-400 mb-14 md:mb-0">
        AI can make mistakes. Verify important suggestions.
      </footer>

      {/* History Drawer */}
      <HistoryDrawer
        isOpen={isHistoryOpen}
        items={historyItems}
        onClose={() => setIsHistoryOpen(false)}
        onSelect={handleSelectHistory}
        onDelete={handleDeleteHistory}
        onClearAll={handleClearHistory}
      />

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
