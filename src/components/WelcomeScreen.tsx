import { ArrowUpRight } from 'lucide-react';
import { SUGGESTED_PROMPTS, type SuggestedPrompt } from '../lib/prompts';
import { NexoraLogo } from './NexoraLogo';

interface WelcomeScreenProps {
  geminiConfigured: boolean;
  activeModelLabel: string;
  onSelectPrompt: (prompt: SuggestedPrompt) => void;
}

export function WelcomeScreen({
  geminiConfigured,
  activeModelLabel,
  onSelectPrompt,
}: WelcomeScreenProps) {
  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6 sm:py-14 animate-nexora-fade">
      <NexoraLogo size="lg" />

      <div className="mt-5 h-px w-20 bg-gradient-to-r from-transparent via-[#C6A66B]/70 to-transparent" />

      <h1 className="mt-6 max-w-xl text-center text-2xl sm:text-[1.9rem] font-semibold tracking-tight text-[#F0EEE9] leading-snug text-balance">
        Precision intelligence for focused executive work.
      </h1>

      <p className="mt-3 max-w-lg text-center text-[15px] leading-relaxed text-[#A6B5C5]">
        Draft briefs, analyze technical trade-offs, or generate structured JSON with{' '}
        <span className="text-[#E5CDA4]">{activeModelLabel}</span> and persistent conversation
        history.
      </p>

      {!geminiConfigured && (
        <div
          role="alert"
          className="mt-6 w-full max-w-2xl rounded-xl border border-[#D9A05B]/35 bg-[#252B36]/85 px-4 py-3 text-sm text-[#F0EEE9]"
        >
          <span className="font-semibold text-[#D9A05B]">Setup required:</span>{' '}
          <span className="text-[#A6B5C5]">
            <code className="font-mono text-xs text-[#E5CDA4]">GEMINI_API_KEY</code> is not yet
            configured on the server. Add it to your environment before sending prompts.
          </span>
        </div>
      )}

      <div className="mt-10 grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2">
        {SUGGESTED_PROMPTS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectPrompt(item)}
            className="group flex flex-col justify-between rounded-xl border border-[#F0EEE9]/9 bg-[#252B36]/65 p-5 text-left transition-all duration-150 hover:border-[#C6A66B]/50 hover:bg-[#252B36] cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#C6A66B]">{item.category}</span>
                <ArrowUpRight
                  className="h-4 w-4 text-[#A6B5C5]/60 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#E5CDA4]"
                  aria-hidden="true"
                />
              </div>
              <h2 className="mt-2 text-[15px] font-semibold text-[#F0EEE9] leading-snug">
                {item.title}
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#A6B5C5]">
                {item.description}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
