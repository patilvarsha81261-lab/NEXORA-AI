import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, RotateCcw } from 'lucide-react';
import type {
  ResponseFormatMode,
  SettingsUpdatePayload,
  SupportedModel,
  ThinkingLevel,
  WorkspaceSettings,
} from '../types/api';
import { formatInteger } from '../lib/format';

interface SettingsPanelProps {
  settings: WorkspaceSettings;
  models: SupportedModel[];
  onSave: (payload: SettingsUpdatePayload) => Promise<void>;
}

const THINKING_LABELS: Record<ThinkingLevel, string> = {
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

const THINKING_DESCRIPTIONS: Record<ThinkingLevel, string> = {
  minimal: 'Fastest turnaround with minimal reasoning overhead.',
  low: 'Lower latency and lighter reasoning token usage.',
  medium: 'Balanced speed and analytical depth.',
  high: 'Deepest reasoning depth available in this workspace.',
};

export function SettingsPanel({ settings, models, onSave }: SettingsPanelProps) {
  const [systemInstruction, setSystemInstruction] = useState(settings.systemInstruction);
  const [model, setModel] = useState(settings.model);
  const [maxOutputTokens, setMaxOutputTokens] = useState(String(settings.maxOutputTokens));
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>(settings.thinkingLevel);
  const [responseFormat, setResponseFormat] = useState<ResponseFormatMode>(settings.responseFormat);
  const [inputCost, setInputCost] = useState(
    settings.inputCostPerMillion === null ? '' : String(settings.inputCostPerMillion),
  );
  const [outputCost, setOutputCost] = useState(
    settings.outputCostPerMillion === null ? '' : String(settings.outputCostPerMillion),
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setSystemInstruction(settings.systemInstruction);
    setModel(settings.model);
    setMaxOutputTokens(String(settings.maxOutputTokens));
    setThinkingLevel(settings.thinkingLevel);
    setResponseFormat(settings.responseFormat);
    setInputCost(
      settings.inputCostPerMillion === null ? '' : String(settings.inputCostPerMillion),
    );
    setOutputCost(
      settings.outputCostPerMillion === null ? '' : String(settings.outputCostPerMillion),
    );
  }, [settings]);

  const selectedModel = useMemo(
    () => models.find((item) => item.id === model) ?? models[0],
    [models, model],
  );

  const handleModelChange = (nextModelId: string) => {
    setModel(nextModelId);
    const nextSpec = models.find((item) => item.id === nextModelId);
    if (!nextSpec) {
      return;
    }
    const parsedMax = Number.parseInt(maxOutputTokens, 10);
    if (!Number.isFinite(parsedMax) || parsedMax > nextSpec.maxOutputTokensLimit) {
      setMaxOutputTokens(String(nextSpec.defaultMaxOutputTokens));
    }
    if (!nextSpec.thinkingLevels.includes(thinkingLevel)) {
      setThinkingLevel(nextSpec.defaultThinkingLevel);
    }
    setSavedNotice(false);
    setError(null);
  };

  const handleResetForm = () => {
    setSystemInstruction(settings.systemInstruction);
    setModel(settings.model);
    setMaxOutputTokens(String(settings.maxOutputTokens));
    setThinkingLevel(settings.thinkingLevel);
    setResponseFormat(settings.responseFormat);
    setInputCost(
      settings.inputCostPerMillion === null ? '' : String(settings.inputCostPerMillion),
    );
    setOutputCost(
      settings.outputCostPerMillion === null ? '' : String(settings.outputCostPerMillion),
    );
    setError(null);
    setSavedNotice(false);
  };

  const isDirty = useMemo(() => {
    const origIn =
      settings.inputCostPerMillion === null ? '' : String(settings.inputCostPerMillion);
    const origOut =
      settings.outputCostPerMillion === null ? '' : String(settings.outputCostPerMillion);
    return (
      systemInstruction !== settings.systemInstruction ||
      model !== settings.model ||
      maxOutputTokens !== String(settings.maxOutputTokens) ||
      thinkingLevel !== settings.thinkingLevel ||
      responseFormat !== settings.responseFormat ||
      inputCost !== origIn ||
      outputCost !== origOut
    );
  }, [
    systemInstruction,
    model,
    maxOutputTokens,
    thinkingLevel,
    responseFormat,
    inputCost,
    outputCost,
    settings,
  ]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedModel || saving) {
      return;
    }

    const parsedMaxTokens = Number.parseInt(maxOutputTokens, 10);
    if (
      !Number.isFinite(parsedMaxTokens) ||
      parsedMaxTokens < 128 ||
      parsedMaxTokens > selectedModel.maxOutputTokensLimit
    ) {
      setError(
        `Maximum output tokens must be between 128 and ${formatInteger(selectedModel.maxOutputTokensLimit)} for ${selectedModel.label}.`,
      );
      return;
    }

    let parsedInputCost: number | null = null;
    let parsedOutputCost: number | null = null;
    if (inputCost.trim() !== '' || outputCost.trim() !== '') {
      if (inputCost.trim() === '' || outputCost.trim() === '') {
        setError('Provide both input and output rates, or leave both blank to disable cost estimates.');
        return;
      }
      parsedInputCost = Number(inputCost);
      parsedOutputCost = Number(outputCost);
      if (
        !Number.isFinite(parsedInputCost) ||
        parsedInputCost < 0 ||
        parsedInputCost > 1000 ||
        !Number.isFinite(parsedOutputCost) ||
        parsedOutputCost < 0 ||
        parsedOutputCost > 1000
      ) {
        setError('Reference pricing rates must be numbers between 0 and 1,000 USD per 1M tokens.');
        return;
      }
    }

    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await onSave({
        systemInstruction,
        model: selectedModel.id,
        maxOutputTokens: parsedMaxTokens,
        thinkingLevel: selectedModel.thinkingLevels.includes(thinkingLevel)
          ? thinkingLevel
          : selectedModel.defaultThinkingLevel,
        temperature: null,
        responseFormat,
        inputCostPerMillion: parsedInputCost,
        outputCostPerMillion: parsedOutputCost,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8 sm:py-10 animate-nexora-fade">
      <div className="mx-auto max-w-[780px]">
        <header className="border-b border-[#F0EEE9]/10 pb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-[#F0EEE9]">
            Workspace Settings
          </h1>
          <p className="mt-1.5 text-[14px] text-[#A6B5C5]">
            Configure how NEXORA AI calls Gemini. Changes are persisted in the SQLite database and
            apply to subsequent messages.
          </p>
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-8 space-y-8">
          {/* Model selection */}
          <section className="space-y-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#F0EEE9]">Gemini Model</h2>
              <p className="mt-0.5 text-[13px] text-[#A6B5C5]">
                Only currently supported models verified for the Interactions API are listed.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {models.map((item) => {
                const selected = item.id === model;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleModelChange(item.id)}
                    className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[#E5CDA4]/70 bg-[#252B36]'
                        : 'border-[#F0EEE9]/10 bg-[#1B1F29] hover:border-[#C6A66B]/40 hover:bg-[#252B36]/75'
                    }`}
                  >
                    <div className="text-[14px] font-semibold text-[#F0EEE9]">{item.label}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#C6A66B]">{item.id}</div>
                    <p className="mt-2 text-[12.5px] leading-relaxed text-[#A6B5C5]">
                      {item.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* System Instructions */}
          <section className="space-y-2.5 border-t border-[#F0EEE9]/8 pt-7">
            <div className="flex items-baseline justify-between gap-4">
              <label
                htmlFor="nexora-system-instruction"
                className="text-[15px] font-semibold text-[#F0EEE9]"
              >
                System Instructions
              </label>
              <span className="font-mono tabular-nums text-[12px] text-[#A6B5C5]/70">
                {systemInstruction.length.toLocaleString()} / 8,000
              </span>
            </div>
            <p className="text-[13px] text-[#A6B5C5]">
              Guide tone, structure, and domain focus across every turn.
            </p>
            <textarea
              id="nexora-system-instruction"
              rows={4}
              maxLength={8000}
              value={systemInstruction}
              onChange={(e) => {
                setSystemInstruction(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="e.g. Respond concisely using bullet points and highlight key risks."
              className="w-full rounded-xl border border-[#F0EEE9]/12 bg-[#12151C] px-4 py-3 text-[14px] leading-relaxed text-[#F0EEE9] placeholder:text-[#A6B5C5]/50 focus:border-[#C6A66B]/70 focus:outline-none transition-colors resize-y"
            />
          </section>

          {/* Response format & Max output tokens */}
          <section className="grid grid-cols-1 gap-7 border-t border-[#F0EEE9]/8 pt-7 sm:grid-cols-2">
            <div className="space-y-2.5">
              <span className="block text-[15px] font-semibold text-[#F0EEE9]">
                Response Format
              </span>
              <p className="text-[13px] text-[#A6B5C5]">
                Switch between formatted prose and validated JSON output.
              </p>
              <div className="inline-flex w-full rounded-lg border border-[#F0EEE9]/10 bg-[#12151C] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setResponseFormat('text');
                    setSavedNotice(false);
                  }}
                  className={`flex-1 rounded-md px-3 py-2 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    responseFormat === 'text'
                      ? 'bg-[#252B36] text-[#E5CDA4]'
                      : 'text-[#A6B5C5] hover:text-[#F0EEE9]'
                  }`}
                >
                  Normal Text
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResponseFormat('json');
                    setSavedNotice(false);
                  }}
                  className={`flex-1 rounded-md px-3 py-2 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    responseFormat === 'json'
                      ? 'bg-[#252B36] text-[#E5CDA4]'
                      : 'text-[#A6B5C5] hover:text-[#F0EEE9]'
                  }`}
                >
                  JSON Output
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <label
                htmlFor="nexora-max-tokens"
                className="block text-[15px] font-semibold text-[#F0EEE9]"
              >
                Max Output Tokens
              </label>
              <p className="text-[13px] text-[#A6B5C5]">
                Includes reasoning and final text tokens (128 to{' '}
                <span className="font-mono tabular-nums">
                  {formatInteger(selectedModel?.maxOutputTokensLimit ?? 65536)}
                </span>
                ).
              </p>
              <input
                id="nexora-max-tokens"
                type="number"
                min={128}
                max={selectedModel?.maxOutputTokensLimit ?? 65536}
                step={128}
                value={maxOutputTokens}
                onChange={(e) => {
                  setMaxOutputTokens(e.target.value);
                  setSavedNotice(false);
                }}
                className="w-full rounded-lg border border-[#F0EEE9]/12 bg-[#12151C] px-3.5 py-2.5 font-mono text-[14px] tabular-nums text-[#F0EEE9] focus:border-[#C6A66B]/70 focus:outline-none transition-colors"
              />
            </div>
          </section>

          {/* Reasoning depth & temperature availability */}
          {selectedModel && (
            <section className="space-y-4 border-t border-[#F0EEE9]/8 pt-7">
              <div>
                <h2 className="text-[15px] font-semibold text-[#F0EEE9]">Reasoning Depth</h2>
                <p className="mt-0.5 text-[13px] text-[#A6B5C5]">
                  {THINKING_DESCRIPTIONS[thinkingLevel]}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedModel.thinkingLevels.map((level) => {
                  const active = level === thinkingLevel;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => {
                        setThinkingLevel(level);
                        setSavedNotice(false);
                      }}
                      className={`rounded-lg border px-4 py-2 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-[#E5CDA4]/70 bg-[#252B36] text-[#E5CDA4]'
                          : 'border-[#F0EEE9]/10 bg-[#12151C] text-[#A6B5C5] hover:border-[#C6A66B]/40 hover:text-[#F0EEE9]'
                      }`}
                    >
                      {THINKING_LABELS[level]}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-[#F0EEE9]/8 bg-[#12151C]/75 px-4 py-3 text-[13px] text-[#A6B5C5]">
                <span className="font-medium text-[#F0EEE9]">Temperature:</span>{' '}
                {selectedModel.temperatureNote}
              </div>
            </section>
          )}

          {/* Optional user-configured reference pricing */}
          <section className="space-y-4 border-t border-[#F0EEE9]/8 pt-7">
            <div>
              <h2 className="text-[15px] font-semibold text-[#F0EEE9]">
                Optional Reference Pricing (For Estimates)
              </h2>
              <p className="mt-0.5 text-[13px] text-[#A6B5C5] leading-relaxed">
                NEXORA AI does not bundle hardcoded pricing rates. Optionally enter your Google
                AI Studio billing rates (USD per 1M tokens) to calculate estimated spend on the
                Usage page from real API token counts.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="nexora-input-cost"
                  className="block text-[13px] font-medium text-[#F0EEE9]"
                >
                  Input Rate (USD / 1M tokens)
                </label>
                <input
                  id="nexora-input-cost"
                  type="number"
                  min={0}
                  max={1000}
                  step="any"
                  value={inputCost}
                  onChange={(e) => {
                    setInputCost(e.target.value);
                    setSavedNotice(false);
                  }}
                  placeholder="Leave blank if unset"
                  className="w-full rounded-lg border border-[#F0EEE9]/12 bg-[#12151C] px-3.5 py-2.5 font-mono text-[14px] tabular-nums text-[#F0EEE9] placeholder:text-[#A6B5C5]/45 focus:border-[#C6A66B]/70 focus:outline-none transition-colors"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="nexora-output-cost"
                  className="block text-[13px] font-medium text-[#F0EEE9]"
                >
                  Output Rate (USD / 1M tokens)
                </label>
                <input
                  id="nexora-output-cost"
                  type="number"
                  min={0}
                  max={1000}
                  step="any"
                  value={outputCost}
                  onChange={(e) => {
                    setOutputCost(e.target.value);
                    setSavedNotice(false);
                  }}
                  placeholder="Leave blank if unset"
                  className="w-full rounded-lg border border-[#F0EEE9]/12 bg-[#12151C] px-3.5 py-2.5 font-mono text-[14px] tabular-nums text-[#F0EEE9] placeholder:text-[#A6B5C5]/45 focus:border-[#C6A66B]/70 focus:outline-none transition-colors"
                />
              </div>
            </div>
          </section>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#E06C75]/35 bg-[#E06C75]/8 px-4 py-3 text-[13.5px] text-[#F0EEE9]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E06C75]" />
              <span>{error}</span>
            </div>
          )}

          {/* Save bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#F0EEE9]/10 pt-6">
            <div className="text-[13px]">
              {savedNotice ? (
                <span className="inline-flex items-center gap-1.5 text-[#7BB68D]">
                  <Check className="h-4 w-4" />
                  Settings saved to SQLite
                </span>
              ) : (
                <span className="text-[#A6B5C5]/75">
                  Conversations are stored locally in plain text SQLite without encryption.
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {isDirty && (
                <button
                  type="button"
                  onClick={handleResetForm}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0EEE9]/15 px-4 py-2 text-[13.5px] font-medium text-[#F0EEE9] hover:bg-[#252B36] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="submit"
                disabled={saving || !isDirty}
                className="inline-flex items-center justify-center rounded-lg bg-[#E5CDA4] px-5 py-2 text-[13.5px] font-semibold text-[#12151C] hover:bg-[#efd9b2] disabled:bg-[#252B36] disabled:text-[#A6B5C5]/50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                {saving ? 'Saving…' : 'Save Settings'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
