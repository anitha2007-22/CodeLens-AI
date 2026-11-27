import type {
  CodeLanguage,
  ImproveResult,
  OutputLanguage,
  ReviewResult,
} from '../types';

export const MAX_CODE_CHARS = 100000;

export const CODE_LANGUAGES: CodeLanguage[] = [
  'Auto-detect',
  'Python',
  'JavaScript',
  'TypeScript',
  'Java',
  'C',
  'C++',
  'C#',
  'Go',
  'Rust',
  'PHP',
  'SQL',
  'HTML/CSS',
];

export const OUTPUT_LANGUAGES: OutputLanguage[] = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Portuguese',
  'Chinese',
];

export interface SampleSnippet {
  label: string;
  language: CodeLanguage;
  code: string;
}

export const SAMPLE_CODE_SNIPPETS: SampleSnippet[] = [
  {
    label: 'Python · Order Discount & Lookup',
    language: 'Python',
    code: `import sqlite3

def get_user_orders(db_path, username, discount_code=None):
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    # Fetch user orders
    query = f"SELECT id, total, status FROM orders WHERE username = '{username}'"
    cursor.execute(query)
    rows = cursor.fetchall()

    results = []
    for i in range(len(rows)):
        order_id, total, status = rows[i]
        if discount_code == "SAVE20":
            total = total - (total * 0.2)
        elif discount_code == "VIP":
            total = total * 0.7
        results.append({
            "id": order_id,
            "total": total,
            "status": status
        })

    return results`,
  },
  {
    label: 'TypeScript · Async Cache Fetcher',
    language: 'TypeScript',
    code: `type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const cache: Record<string, CacheEntry<any>> = {};

export async function fetchWithCache<T>(url: string, ttlMs = 5000): Promise<T> {
  const existing = cache[url];
  if (existing && existing.expiresAt > Date.now()) {
    return existing.value;
  }

  const res = await fetch(url);
  const data = await res.json();

  cache[url] = {
    value: data,
    expiresAt: Date.now() + ttlMs,
  };

  return data;
}`,
  },
  {
    label: 'SQL · Active Customer Revenue',
    language: 'SQL',
    code: `SELECT
    u.id,
    u.email,
    COUNT(o.id) AS order_count,
    SUM(o.amount_cents) / 100 AS total_dollars
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE u.created_at >= '2026-01-01'
  AND o.status != 'cancelled'
GROUP BY u.id
ORDER BY total_dollars DESC;`,
  },
];

export function detectCodeLanguageHeuristic(code: string): Exclude<CodeLanguage, 'Auto-detect'> {
  const trimmed = code.trim();
  if (!trimmed) return 'JavaScript';

  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|WITH)\b/im.test(trimmed) && /\b(FROM|WHERE|JOIN|TABLE|VALUES)\b/i.test(trimmed)) {
    return 'SQL';
  }
  if (/^\s*<\?php/i.test(trimmed) || /\$[a-zA-Z_]\w*\s*=/.test(trimmed)) {
    return 'PHP';
  }
  if (/^\s*<!DOCTYPE|^\s*<html|<div\b|<style\b|\.[a-zA-Z_-]+\s*\{[^}]*:/m.test(trimmed)) {
    return 'HTML/CSS';
  }
  if (/\bpackage\s+main\b|\bfunc\s+\w+\(.*\)\s*(\w+|\()|\bfmt\.Print/.test(trimmed)) {
    return 'Go';
  }
  if (/\bfn\s+\w+\s*\(|\blet\s+mut\b|\bprintln!\s*\(|::\w+/.test(trimmed)) {
    return 'Rust';
  }
  if (/\busing\s+System;|\bnamespace\s+\w+|\bpublic\s+class\b.*\bstatic\s+void\s+Main\b|\bConsole\.WriteLine/.test(trimmed)) {
    return 'C#';
  }
  if (/\bpublic\s+class\s+\w+|\bSystem\.out\.print|\bimport\s+java\./.test(trimmed)) {
    return 'Java';
  }
  if (/#include\s*<iostream>|\bstd::|\btemplate\s*</.test(trimmed)) {
    return 'C++';
  }
  if (/#include\s*<stdio\.h>|\bprintf\s*\(|\bmalloc\s*\(/.test(trimmed)) {
    return 'C';
  }
  if (/^\s*(def|class|import|from)\s+\w+/m.test(trimmed) && /:\s*(#.*)?$/m.test(trimmed)) {
    return 'Python';
  }
  if (/\binterface\s+\w+|\btype\s+\w+\s*=|:\s*(string|number|boolean|Promise<|Record<)/.test(trimmed)) {
    return 'TypeScript';
  }
  return 'JavaScript';
}

export function languageToPrismId(lang: CodeLanguage, code: string): string {
  const resolved = lang === 'Auto-detect' ? detectCodeLanguageHeuristic(code) : lang;
  switch (resolved) {
    case 'Python':
      return 'python';
    case 'JavaScript':
      return 'javascript';
    case 'TypeScript':
      return 'typescript';
    case 'Java':
      return 'java';
    case 'C':
      return 'c';
    case 'C++':
      return 'cpp';
    case 'C#':
      return 'csharp';
    case 'Go':
      return 'go';
    case 'Rust':
      return 'rust';
    case 'PHP':
      return 'php';
    case 'SQL':
      return 'sql';
    case 'HTML/CSS':
      return 'markup';
    default:
      return 'typescript';
  }
}

export function reviewToMarkdown(review: ReviewResult): string {
  const lines: string[] = [
    `# Code Review`,
    '',
    `**Overall Score:** ${review.score}/10`,
    '',
    review.summary,
    '',
  ];

  if (!review.issues || review.issues.length === 0) {
    lines.push('No bugs or major issues were detected.');
    return lines.join('\n');
  }

  const categories = ['Bugs', 'Security', 'Performance', 'Readability', 'Best Practices'] as const;
  for (const cat of categories) {
    const items = review.issues.filter((i) => i.category === cat);
    if (items.length === 0) continue;
    lines.push(`## ${cat} (${items.length})`, '');
    for (const item of items) {
      lines.push(`### [${item.severity}] ${item.title} (${item.line})`);
      lines.push('');
      lines.push(`**Why it matters:** ${item.explanation}`);
      lines.push('');
      lines.push(`**Suggested fix:**\n${item.fix}`);
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function improveToMarkdown(improve: ImproveResult, language: CodeLanguage, code: string): string {
  const prismLang = languageToPrismId(language, code);
  const lines: string[] = [
    `# Refactored Code`,
    '',
    `\`\`\`${prismLang}`,
    improve.refactoredCode,
    `\`\`\``,
    '',
    `## Changelog`,
    '',
  ];

  for (const item of improve.changelog) {
    lines.push(`- **${item.title}**: ${item.reason}`);
  }

  return lines.join('\n');
}

export function extractSnippetTitle(code: string, language: CodeLanguage): string {
  const firstMeaningful = code
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('//') && !l.startsWith('#') && !l.startsWith('/*'));

  const base = firstMeaningful || code.trim().split('\n')[0] || 'Untitled snippet';
  const clean = base.replace(/\s+/g, ' ').slice(0, 44);
  const prefix = language === 'Auto-detect' ? detectCodeLanguageHeuristic(code) : language;
  return `${prefix} · ${clean}${base.length > 44 ? '…' : ''}`;
}

export function parseFirstLineNumber(lineRef: string): number | null {
  const match = lineRef.match(/\d+/);
  if (!match) return null;
  const num = Number.parseInt(match[0], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function parseIssueLineNumbers(lineRef: string): number[] {
  if (!lineRef) return [];
  const lines = new Set<number>();

  // Match ranges like "4-8", "4–8", "4 to 8"
  const rangeRegex = /(\d+)\s*(?:-|–|—|\bto\b)\s*(\d+)/gi;
  let match: RegExpExecArray | null;
  let cleaned = lineRef;

  while ((match = rangeRegex.exec(lineRef)) !== null) {
    const start = Number.parseInt(match[1], 10);
    const end = Number.parseInt(match[2], 10);
    if (Number.isFinite(start) && Number.isFinite(end) && start > 0 && end >= start) {
      const cappedEnd = Math.min(end, start + 49);
      for (let ln = start; ln <= cappedEnd; ln++) {
        lines.add(ln);
      }
    }
    cleaned = cleaned.replace(match[0], ' ');
  }

  // Match standalone line numbers like "Line 3, 7"
  const singleRegex = /\d+/g;
  while ((match = singleRegex.exec(cleaned)) !== null) {
    const num = Number.parseInt(match[0], 10);
    if (Number.isFinite(num) && num > 0) {
      lines.add(num);
    }
  }

  return Array.from(lines).sort((a, b) => a - b);
}
