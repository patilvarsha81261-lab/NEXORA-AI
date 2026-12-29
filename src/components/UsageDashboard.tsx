import { RefreshCw, Settings } from 'lucide-react';
import type { UsageSummary } from '../types/api';
import { formatInteger, formatUsdEstimate } from '../lib/format';

interface UsageDashboardProps {
  usage: UsageSummary | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

export function UsageDashboard({
  usage,
  isLoading,
  error,
  onRefresh,
  onOpenSettings,
}: UsageDashboardProps) {
  return (
    <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8 sm:py-10 animate-nexora-fade">
      <div className="mx-auto max-w-[920px]">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#F0EEE9]/10 pb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#F0EEE9]">
              Usage Overview
            </h1>
            <p className="mt-1.5 text-[14px] text-[#A6B5C5]">
              Recorded directly from SQLite history and token metadata returned by the Gemini API.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-[#F0EEE9]/14 bg-[#252B36] px-4 py-2 text-[13px] font-medium text-[#F0EEE9] hover:border-[#C6A66B]/50 hover:text-[#E5CDA4] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </header>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-[#E06C75]/35 bg-[#E06C75]/8 px-4 py-3 text-sm text-[#F0EEE9]"
          >
            {error}
          </div>
        )}

        {isLoading && !usage ? (
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-28 rounded-xl border border-[#F0EEE9]/8 bg-[#252B36]/55 animate-pulse"
              />
            ))}
          </div>
        ) : usage ? (
          <div className="mt-8 space-y-9">
            {/* Primary metric strip */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#F0EEE9]/10 bg-[#252B36]/65 p-5">
                <div className="text-[12.5px] font-medium text-[#A6B5C5]">Conversations</div>
                <div className="mt-2 font-mono text-3xl font-medium tabular-nums text-[#F0EEE9]">
                  {formatInteger(usage.totalConversations)}
                </div>
                <div className="mt-2 text-[12px] text-[#A6B5C5]/70 font-mono tabular-nums">
                  {formatInteger(usage.totalMessages)} total msgs
                </div>
              </div>

              <div className="rounded-xl border border-[#F0EEE9]/10 bg-[#252B36]/65 p-5">
                <div className="text-[12.5px] font-medium text-[#A6B5C5]">Input Tokens</div>
                <div className="mt-2 font-mono text-3xl font-medium tabular-nums text-[#F0EEE9]">
                  {usage.hasAnyTokenData ? formatInteger(usage.totalInputTokens) : '—'}
                </div>
                <div className="mt-2 text-[12px] text-[#A6B5C5]/70">
                  {usage.hasAnyTokenData
                    ? `Across ${formatInteger(usage.messagesWithTokenData)} replies`
                    : 'No API metadata yet'}
                </div>
              </div>

              <div className="rounded-xl border border-[#F0EEE9]/10 bg-[#252B36]/65 p-5">
                <div className="text-[12.5px] font-medium text-[#A6B5C5]">Output Tokens</div>
                <div className="mt-2 font-mono text-3xl font-medium tabular-nums text-[#F0EEE9]">
                  {usage.hasAnyTokenData ? formatInteger(usage.totalOutputTokens) : '—'}
                </div>
                <div className="mt-2 text-[12px] text-[#A6B5C5]/70 font-mono tabular-nums">
                  {usage.hasAnyTokenData && usage.totalThoughtTokens > 0
                    ? `${formatInteger(usage.totalThoughtTokens)} thought`
                    : 'Reported by Gemini'}
                </div>
              </div>

              <div className="rounded-xl border border-[#C6A66B]/30 bg-[#252B36]/80 p-5">
                <div className="text-[12.5px] font-medium text-[#E5CDA4]">Estimated Cost</div>
                <div className="mt-2 font-mono text-2xl sm:text-[1.65rem] font-medium tabular-nums text-[#E5CDA4] leading-tight">
                  {usage.pricingConfigured && usage.hasAnyTokenData
                    ? formatUsdEstimate(usage.estimatedTotalCost)
                    : 'Not configured'}
                </div>
                <div className="mt-2 text-[12px] text-[#A6B5C5]/80">
                  {usage.pricingConfigured
                    ? 'Estimate from custom rates'
                    : 'Set rates in Settings'}
                </div>
              </div>
            </section>

            {/* Honest cost transparency banner */}
            {!usage.pricingConfigured && (
              <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#F0EEE9]/10 bg-[#12151C]/80 px-5 py-4">
                <div className="max-w-xl">
                  <h2 className="text-[14px] font-semibold text-[#F0EEE9]">
                    Estimated cost requires your billing rates
                  </h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#A6B5C5]">
                    NEXORA AI never invents pricing figures. Add your input and output USD per 1M
                    token rates in Settings to compute an estimated cost from genuine API usage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#C6A66B]/45 bg-[#252B36] px-4 py-2 text-[13px] font-medium text-[#E5CDA4] hover:bg-[#2d3442] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Configure Rates</span>
                </button>
              </section>
            )}

            {/* Message breakdown */}
            <section className="border-t border-[#F0EEE9]/8 pt-7">
              <h2 className="text-[16px] font-semibold text-[#F0EEE9]">Conversation Breakdown</h2>
              <div className="mt-4 grid grid-cols-2 gap-6 sm:grid-cols-4 border-y border-[#F0EEE9]/8 py-5">
                <div>
                  <div className="text-[12.5px] text-[#A6B5C5]">User Messages</div>
                  <div className="mt-1 font-mono text-xl tabular-nums text-[#F0EEE9]">
                    {formatInteger(usage.totalUserMessages)}
                  </div>
                </div>
                <div>
                  <div className="text-[12.5px] text-[#A6B5C5]">Assistant Replies</div>
                  <div className="mt-1 font-mono text-xl tabular-nums text-[#F0EEE9]">
                    {formatInteger(usage.totalAssistantMessages)}
                  </div>
                </div>
                <div>
                  <div className="text-[12.5px] text-[#A6B5C5]">Stopped Turns</div>
                  <div className="mt-1 font-mono text-xl tabular-nums text-[#D9A05B]">
                    {formatInteger(usage.stoppedMessages)}
                  </div>
                </div>
                <div>
                  <div className="text-[12.5px] text-[#A6B5C5]">Failed Turns</div>
                  <div className="mt-1 font-mono text-xl tabular-nums text-[#E06C75]">
                    {formatInteger(usage.errorMessages)}
                  </div>
                </div>
              </div>
              {usage.pricingConfigured && usage.hasAnyTokenData && (
                <p className="mt-3 text-[12.5px] text-[#A6B5C5]/80 font-mono tabular-nums">
                  Estimate breakdown — Input: {formatUsdEstimate(usage.estimatedInputCost)} ($
                  {usage.inputCostPerMillion}/1M) · Output:{' '}
                  {formatUsdEstimate(usage.estimatedOutputCost)} (${usage.outputCostPerMillion}/1M).
                  Actual invoices are determined solely by Google AI Studio billing.
                </p>
              )}
            </section>

            {/* Per-model table */}
            <section className="space-y-3 border-t border-[#F0EEE9]/8 pt-7">
              <h2 className="text-[16px] font-semibold text-[#F0EEE9]">Usage by Model</h2>
              {usage.byModel.length === 0 ? (
                <p className="rounded-xl border border-[#F0EEE9]/8 bg-[#12151C]/60 px-5 py-8 text-center text-[13.5px] text-[#A6B5C5]">
                  No assistant responses have been recorded yet. Send a message to start tracking
                  real usage metadata.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#F0EEE9]/10">
                  <table className="w-full min-w-[560px] text-left text-[13px]">
                    <thead className="bg-[#12151C] text-[#A6B5C5]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Model</th>
                        <th className="px-4 py-3 text-right font-medium">Replies</th>
                        <th className="px-4 py-3 text-right font-medium">Input</th>
                        <th className="px-4 py-3 text-right font-medium">Output</th>
                        <th className="px-4 py-3 text-right font-medium">Thought</th>
                        <th className="px-4 py-3 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EEE9]/6 bg-[#252B36]/40">
                      {usage.byModel.map((row) => {
                        const hasTokens = row.messagesWithTokenData > 0;
                        return (
                          <tr
                            key={row.model}
                            className="hover:bg-[#252B36]/80 transition-colors"
                          >
                            <td className="px-4 py-3 font-mono text-[12.5px] text-[#E5CDA4]">
                              {row.model}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#F0EEE9]">
                              {formatInteger(row.assistantMessages)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#A6B5C5]">
                              {hasTokens ? formatInteger(row.inputTokens) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#A6B5C5]">
                              {hasTokens ? formatInteger(row.outputTokens) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#A6B5C5]">
                              {hasTokens && row.thoughtTokens > 0
                                ? formatInteger(row.thoughtTokens)
                                : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#F0EEE9]">
                              {hasTokens ? formatInteger(row.totalTokens) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Recent activity table */}
            {usage.recentActivity.length > 0 && (
              <section className="space-y-3 border-t border-[#F0EEE9]/8 pt-7">
                <h2 className="text-[16px] font-semibold text-[#F0EEE9]">Recent Daily Activity</h2>
                <div className="overflow-x-auto rounded-xl border border-[#F0EEE9]/10">
                  <table className="w-full min-w-[420px] text-left text-[13px]">
                    <thead className="bg-[#12151C] text-[#A6B5C5]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Date (UTC)</th>
                        <th className="px-4 py-3 text-right font-medium">Messages</th>
                        <th className="px-4 py-3 text-right font-medium">Input Tokens</th>
                        <th className="px-4 py-3 text-right font-medium">Output Tokens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EEE9]/6 bg-[#252B36]/40">
                      {usage.recentActivity.map((day) => (
                        <tr
                          key={day.date}
                          className="hover:bg-[#252B36]/80 transition-colors"
                        >
                          <td className="px-4 py-3 font-mono tabular-nums text-[#F0EEE9]">
                            {day.date}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#F0EEE9]">
                            {formatInteger(day.messages)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#A6B5C5]">
                            {day.inputTokens > 0 ? formatInteger(day.inputTokens) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#A6B5C5]">
                            {day.outputTokens > 0 ? formatInteger(day.outputTokens) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
