export type AnalysisMode = 'explain' | 'review' | 'improve' | 'tests' | 'docs';

export type PrimaryMode = 'explain' | 'review' | 'improve';

export type ExplanationLevel = 'Beginner' | 'Intermediate' | 'Expert';

export type CodeLanguage =
  | 'Auto-detect'
  | 'Python'
  | 'JavaScript'
  | 'TypeScript'
  | 'Java'
  | 'C'
  | 'C++'
  | 'C#'
  | 'Go'
  | 'Rust'
  | 'PHP'
  | 'SQL'
  | 'HTML/CSS';

export type OutputLanguage =
  | 'English'
  | 'Hindi'
  | 'Spanish'
  | 'French'
  | 'German'
  | 'Japanese'
  | 'Portuguese'
  | 'Chinese';

export type IssueCategory =
  | 'Bugs'
  | 'Security'
  | 'Performance'
  | 'Readability'
  | 'Best Practices';

export type IssueSeverity = 'High' | 'Medium' | 'Low';

export interface ReviewIssue {
  category: IssueCategory;
  severity: IssueSeverity;
  line: string;
  title: string;
  explanation: string;
  fix: string;
}

export interface ReviewResult {
  detectedLanguage?: string;
  score: number;
  summary: string;
  issues: ReviewIssue[];
}

export interface ChangelogItem {
  title: string;
  reason: string;
}

export interface ImproveResult {
  detectedLanguage?: string;
  refactoredCode: string;
  changelog: ChangelogItem[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

export interface HistoryItem {
  id: string;
  title: string;
  code: string;
  language: CodeLanguage;
  level: ExplanationLevel;
  outputLanguage: OutputLanguage;
  mode: AnalysisMode;
  markdownResult: string;
  reviewResult: ReviewResult | null;
  improveResult: ImproveResult | null;
  chatMessages: ChatMessage[];
  createdAt: number;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface ExecutionLogEntry {
  level: 'stdout' | 'warn' | 'error' | 'info';
  text: string;
}

export interface ExecutionResult {
  runtimeLabel: string;
  isSimulated: boolean;
  htmlPreview?: string;
  logs: ExecutionLogEntry[];
  stderr?: string;
  exitCode: number;
  durationMs?: number;
  note?: string;
}

