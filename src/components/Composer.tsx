import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import type { ResponseFormatMode, ThinkingLevel } from '../types/api';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  onOpenSettings: () => void;
  isGenerating: boolean;
  disabled?: boolean;
  modelLabel: string;
  responseFormat: ResponseFormatMode;
  thinkingLevel: ThinkingLevel;
}

const MAX_LENGTH = 32_000;

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  onOpenSettings,
  isGenerating,
  disabled = false,
  modelLabel,
  responseFormat,
  thinkingLevel,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  const attemptSend = () => {
    if (isGenerating || disabled) {
      return;
    }
    const trimmed = value.trim();
    if (!trimmed) {
      setValidationError('Enter a prompt before sending.');
      return;
    }
    if (trimmed.length > MAX_LENGTH) {
      setValidationError('Prompt exceeds the 32,000 character limit.');
      return;
    }
    setValidationError(null);
    onSend();
  };

  return (
    <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6 sm:pb-6">
      <div className="mx-auto max-w-[820px]">
        <div
          className={`rounded-2xl border bg-[#252B36] transition-colors ${
            validationError
              ? 'border-[#E06C75]/60'
              : 'border-[#F0EEE9]/12 focus-within:border-[#C6A66B]/60'
          }`}
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            maxLength={MAX_LENGTH + 1}
            disabled={disabled}
            onChange={(e) => {
              onChange(e.target.value);
              if (validationError) {
                setValidationError(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                attemptSend();
              }
            }}
            placeholder={
              responseFormat === 'json'
                ? 'Describe the structured JSON output you need…'
                : 'Ask NEXORA AI anything…'
            }
            aria-label="Message prompt"
            className="block max-h-[220px] min-h-[54px] w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-relaxed text-[#F0EEE9] placeholder:text-[#A6B5C5]/60 focus:outline-none disabled:opacity-60"
          />

          <div className="flex items-center justify-between gap-3 px-3 pb-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-[#A6B5C5] hover:bg-[#171A23]/60 hover:text-[#E5CDA4] transition-colors cursor-pointer"
              title="Configure model and output settings"
            >
              <span className="truncate font-medium text-[#E5CDA4]">{modelLabel}</span>
              <span aria-hidden="true" className="text-[#A6B5C5]/40">
                ·
              </span>
              <span className="whitespace-nowrap capitalize">{thinkingLevel}</span>
              <span aria-hidden="true" className="text-[#A6B5C5]/40">
                ·
              </span>
              <span className="whitespace-nowrap">
                {responseFormat === 'json' ? 'JSON' : 'Text'}
              </span>
            </button>

            <div className="flex items-center gap-2.5 shrink-0">
              {value.length > 24_000 && (
                <span
                  className={`text-[11.5px] font-mono tabular-nums ${
                    value.length > MAX_LENGTH ? 'text-[#E06C75]' : 'text-[#A6B5C5]/75'
                  }`}
                >
                  {value.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}
                </span>
              )}

              {isGenerating ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generation"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5CDA4]/40 bg-[#171A23] px-3.5 text-[13px] font-medium text-[#E5CDA4] hover:border-[#E5CDA4] hover:bg-[#12151C] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={attemptSend}
                  disabled={disabled || !value.trim()}
                  aria-label="Send message"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#E5CDA4] text-[#12151C] transition-all hover:bg-[#efd9b2] disabled:bg-[#171A23] disabled:text-[#A6B5C5]/40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ArrowUp className="h-4.5 w-4.5" strokeWidth={2.25} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-4 px-1 text-[11.5px] text-[#A6B5C5]/60">
          {validationError ? (
            <span role="alert" className="text-[#E06C75]">
              {validationError}
            </span>
          ) : (
            <span>Enter to send · Shift + Enter for new line</span>
          )}
          <span className="hidden sm:inline whitespace-nowrap">
            Verify important outputs independently
          </span>
        </div>
      </div>
    </div>
  );
}
