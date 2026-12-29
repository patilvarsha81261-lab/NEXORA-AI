import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertCircle, Check, Copy, RotateCcw } from 'lucide-react';
import type { ChatMessage } from '../types/api';
import {
  formatInteger,
  formatMessageTimestamp,
  prettyPrintJsonIfValid,
} from '../lib/format';
import { NexoraLogo } from './NexoraLogo';

interface ChatMessageItemProps {
  message: ChatMessage;
  isStreaming?: boolean;
  canRetry?: boolean;
  onRetry?: () => void;
}

function isSafeHref(href: string | undefined): boolean {
  if (!href) {
    return false;
  }
  try {
    const parsed = new URL(href, 'https://example.com');
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

export function ChatMessageItem({
  message,
  isStreaming = false,
  canRetry = false,
  onRetry,
}: ChatMessageItemProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const textToCopy = message.content || message.errorMessage || '';
    if (!textToCopy) {
      return;
    }
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted iframe contexts; fallback cleanly.
      const area = document.createElement('textarea');
      area.value = textToCopy;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        area.remove();
      }
    }
  };

  const isUser = message.role === 'user';
  const hasRealTokens =
    message.inputTokens !== null ||
    message.outputTokens !== null ||
    message.totalTokens !== null;

  if (isUser) {
    return (
      <article className="flex flex-col items-end animate-nexora-fade">
        <div className="max-w-[85%] sm:max-w-[74%] rounded-2xl rounded-tr-md border border-[#C6A66B]/25 bg-[#252B36] px-4 py-3 text-[15px] leading-relaxed text-[#F0EEE9] whitespace-pre-wrap break-words">
          {message.content}
        </div>
        <div className="mt-1.5 flex items-center gap-2 px-1 text-[11.5px] text-[#A6B5C5]/65">
          <span className="font-mono tabular-nums">
            {formatMessageTimestamp(message.createdAt)}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Copy message"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[#A6B5C5]/75 hover:text-[#E5CDA4] transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[#7BB68D]" />
                <span className="text-[#7BB68D]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </article>
    );
  }

  const isJsonMode = message.responseFormat === 'json';
  const jsonInfo =
    isJsonMode && message.content ? prettyPrintJsonIfValid(message.content) : null;

  return (
    <article className="flex items-start gap-3.5 animate-nexora-fade">
      <div className="mt-0.5 shrink-0">
        <NexoraLogo size="sm" showWordmark={false} />
      </div>

      <div className="min-w-0 flex-1">
        {/* Assistant header metadata (quiet unboxed text with separators) */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#A6B5C5]">
          <span className="font-semibold text-[#F0EEE9]">NEXORA AI</span>
          {message.model && (
            <>
              <span aria-hidden="true" className="text-[#A6B5C5]/40">
                ·
              </span>
              <span className="text-[#C6A66B]">{message.model}</span>
            </>
          )}
          {isJsonMode && (
            <>
              <span aria-hidden="true" className="text-[#A6B5C5]/40">
                ·
              </span>
              <span className="text-[#A6B5C5]">JSON mode</span>
            </>
          )}
          <span aria-hidden="true" className="text-[#A6B5C5]/40">
            ·
          </span>
          <span className="font-mono tabular-nums text-[#A6B5C5]/75">
            {formatMessageTimestamp(message.createdAt)}
          </span>
        </div>

        {/* Message body */}
        <div className="mt-2">
          {message.status === 'error' && !message.content ? (
            <div
              role="alert"
              className="rounded-xl border border-[#E06C75]/35 bg-[#E06C75]/8 px-4 py-3 text-sm text-[#F0EEE9]"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E06C75]" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[#E06C75]">Unable to complete response</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#F0EEE9]/85">
                    {message.errorMessage || 'An unexpected error occurred while calling Gemini.'}
                  </p>
                </div>
              </div>
            </div>
          ) : isStreaming && !message.content ? (
            <div className="flex items-center gap-2.5 py-2 text-[13.5px] text-[#A6B5C5]">
              <div className="flex items-center gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-[#E5CDA4] nexora-thinking-bar" />
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[#C6A66B] nexora-thinking-bar"
                  style={{ animationDelay: '180ms' }}
                />
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[#E5CDA4] nexora-thinking-bar"
                  style={{ animationDelay: '360ms' }}
                />
              </div>
              <span>Thinking with Gemini…</span>
            </div>
          ) : isJsonMode && jsonInfo ? (
            <div>
              {message.jsonValid === false && (
                <div
                  role="alert"
                  className="mb-2.5 flex items-start gap-2 rounded-lg border border-[#D9A05B]/35 bg-[#D9A05B]/8 px-3 py-2 text-[12.5px] text-[#F0EEE9]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D9A05B]" />
                  <span>
                    {message.errorMessage ||
                      'The model output could not be parsed as valid JSON. Raw output is shown below.'}
                  </span>
                </div>
              )}
              <pre className="overflow-x-auto rounded-xl border border-[#F0EEE9]/10 bg-[#12151C] p-4 font-mono text-[12.5px] leading-relaxed text-[#E5CDA4]">
                <code>{jsonInfo.formatted}</code>
              </pre>
            </div>
          ) : (
            <div className="nexora-prose">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  a: ({ href, children }) =>
                    isSafeHref(href) ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {children}
                      </a>
                    ) : (
                      <span>{children}</span>
                    ),
                }}
              >
                {message.content}
              </ReactMarkdown>
              {isStreaming && (
                <span
                  aria-hidden="true"
                  className="ml-0.5 inline-block h-4 w-[2px] align-middle bg-[#E5CDA4] nexora-thinking-bar"
                />
              )}
            </div>
          )}

          {message.status === 'stopped' && (
            <p className="mt-2 text-xs text-[#D9A05B]">
              Generation stopped before completion.
            </p>
          )}
        </div>

        {/* Footer actions & genuine API token metadata */}
        {!isStreaming && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-[#A6B5C5]/75">
            {message.content && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label="Copy assistant response"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[#252B36] hover:text-[#E5CDA4] transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#7BB68D]" />
                    <span className="text-[#7BB68D]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}

            {canRetry && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[#E5CDA4] hover:bg-[#252B36] transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            )}

            {hasRealTokens && (
              <span className="font-mono tabular-nums text-[#A6B5C5]/60">
                {message.inputTokens !== null && `In ${formatInteger(message.inputTokens)}`}
                {message.inputTokens !== null && message.outputTokens !== null && ' · '}
                {message.outputTokens !== null && `Out ${formatInteger(message.outputTokens)}`}
                {message.thoughtTokens !== null &&
                  message.thoughtTokens > 0 &&
                  ` · Thought ${formatInteger(message.thoughtTokens)}`}
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
