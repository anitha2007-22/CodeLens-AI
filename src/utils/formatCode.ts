import * as prettier from 'prettier/standalone';
import * as parserBabel from 'prettier/plugins/babel';
import * as parserEstree from 'prettier/plugins/estree';
import * as parserTypescript from 'prettier/plugins/typescript';
import * as parserHtml from 'prettier/plugins/html';
import * as parserPostcss from 'prettier/plugins/postcss';
import { format as formatSql } from 'sql-formatter';
import type { CodeLanguage } from '../types';
import { detectCodeLanguageHeuristic } from './codeUtils';

function formatBraceLanguage(code: string): string {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  const formatted: string[] = [];
  let indentLevel = 0;
  let consecutiveBlanks = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      consecutiveBlanks += 1;
      if (consecutiveBlanks <= 1 && formatted.length > 0) {
        formatted.push('');
      }
      continue;
    }
    consecutiveBlanks = 0;

    // Strip string literals & line comments before counting braces
    const codeOnly = trimmed
      .replace(/\/\/.*$/, '')
      .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '');

    const leadingCloses = /^(\s*[}\])])+/.test(trimmed)
      ? (trimmed.match(/^[}\])]+/)?.[0].length ?? 0)
      : 0;

    const currentIndent = Math.max(0, indentLevel - leadingCloses);
    formatted.push(`${'  '.repeat(currentIndent)}${trimmed}`);

    const opens = (codeOnly.match(/[{[(]/g) || []).length;
    const closes = (codeOnly.match(/[}\])]/g) || []).length;
    indentLevel = Math.max(0, indentLevel + opens - closes);
  }

  return formatted.join('\n').trimEnd() + '\n';
}

function formatPythonWhitespace(code: string): string {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  const formatted: string[] = [];
  let consecutiveBlanks = 0;

  for (const rawLine of lines) {
    const expandedTabs = rawLine.replace(/^\t+/, (tabs) => '    '.repeat(tabs.length));
    const trimmedRight = expandedTabs.replace(/\s+$/, '');
    if (!trimmedRight) {
      consecutiveBlanks += 1;
      if (consecutiveBlanks <= 2 && formatted.length > 0) {
        formatted.push('');
      }
      continue;
    }
    consecutiveBlanks = 0;
    formatted.push(trimmedRight);
  }

  return formatted.join('\n').trimEnd() + '\n';
}

export interface FormatResult {
  formatted: string;
  engine: string;
}

export async function formatUserCode(
  code: string,
  language: CodeLanguage
): Promise<FormatResult> {
  const resolved =
    language === 'Auto-detect' ? detectCodeLanguageHeuristic(code) : language;

  if (resolved === 'JavaScript') {
    const formatted = await prettier.format(code, {
      parser: 'babel',
      plugins: [parserBabel, parserEstree],
      semi: true,
      singleQuote: true,
      tabWidth: 2,
      trailingComma: 'es5',
    });
    return { formatted, engine: 'Prettier' };
  }

  if (resolved === 'TypeScript') {
    const formatted = await prettier.format(code, {
      parser: 'typescript',
      plugins: [parserTypescript, parserEstree],
      semi: true,
      singleQuote: true,
      tabWidth: 2,
      trailingComma: 'es5',
    });
    return { formatted, engine: 'Prettier' };
  }

  if (resolved === 'HTML/CSS') {
    const isHtml = code.trimStart().startsWith('<');
    const formatted = await prettier.format(code, {
      parser: isHtml ? 'html' : 'css',
      plugins: isHtml ? [parserHtml] : [parserPostcss],
      tabWidth: 2,
    });
    return { formatted, engine: 'Prettier' };
  }

  if (resolved === 'SQL') {
    const formatted = formatSql(code, { tabWidth: 2, keywordCase: 'upper' });
    return { formatted: `${formatted.trimEnd()}\n`, engine: 'SQL Formatter' };
  }

  if (resolved === 'Python') {
    return {
      formatted: formatPythonWhitespace(code),
      engine: 'Auto-indent',
    };
  }

  return {
    formatted: formatBraceLanguage(code),
    engine: 'Auto-indent',
  };
}
