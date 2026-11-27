import React, { useRef, useState } from 'react';
import { MessageSquare, Send, Square } from 'lucide-react';
import type { ChatMessage } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface FollowUpChatProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  isDark: boolean;
  onSend: (question: string) => void;
  onStop: () => void;
}

const SUGGESTED_QUESTIONS = [
  'Why is this a bug?',
  'Explain line 1',
  'How can I optimize this further?',
];

export const FollowUpChat: React.FC<FollowUpChatProps> = ({
  messages,
  isStreaming,
  isDark,
  onSend,
  onStop,
}) => {
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    onSend(trimmed);
  };

  return (
    <section
      aria-label="Follow-up questions"
      className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-indigo-500 dark:text-indigo-400" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Follow-up questions
          </h3>
        </div>
        {messages.length === 0 && (
          <div className="hidden sm:flex items-center gap-1.5">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onSend(q)}
                disabled={isStreaming}
                className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:border-indigo-400 dark:hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </div>

      {messages.length > 0 && (
        <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl px-4 py-3 text-sm ${
                msg.role === 'user'
                  ? 'ml-8 bg-indigo-500/10 border border-indigo-500/20 text-slate-900 dark:text-slate-100'
                  : 'mr-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {msg.role === 'user' ? 'You' : 'CodeLens'}
              </div>
              {msg.role === 'user' ? (
                <p className="text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {msg.content}
                </p>
              ) : msg.content ? (
                <MarkdownRenderer content={msg.content} isDark={isDark} />
              ) : (
                <div className="space-y-2 py-1">
                  <div className="h-3 w-3/4 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                  <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Ask about this code (e.g. "Why is this a bug?", "Explain line 12")'
          aria-label="Ask a follow-up question about the code"
          maxLength={2000}
          className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow duration-150"
        />
        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop follow-up response"
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send follow-up question"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:from-indigo-600 hover:to-violet-600 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1E293B]"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ask</span>
          </button>
        )}
      </form>
    </section>
  );
};
