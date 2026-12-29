export function formatMessageTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) {
    return 'Just now';
  }
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatInteger(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat(undefined).format(Math.round(value));
}

export function formatUsdEstimate(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'Not configured';
  }
  if (amount > 0 && amount < 0.0001) {
    return '<$0.0001';
  }
  if (amount < 1) {
    return `$${amount.toFixed(4)}`;
  }
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(amount);
}

/**
 * Pure cost calculation using strictly user-supplied reference rates.
 * Returns null if rates or real token counts are missing so pricing is never invented.
 */
export function calculateEstimatedCost(
  inputTokens: number | null,
  outputTokens: number | null,
  inputCostPerMillion: number | null,
  outputCostPerMillion: number | null,
): { inputCost: number; outputCost: number; totalCost: number } | null {
  if (
    inputCostPerMillion === null ||
    outputCostPerMillion === null ||
    !Number.isFinite(inputCostPerMillion) ||
    !Number.isFinite(outputCostPerMillion) ||
    (inputTokens === null && outputTokens === null)
  ) {
    return null;
  }
  const inputCost = ((inputTokens ?? 0) / 1_000_000) * inputCostPerMillion;
  const outputCost = ((outputTokens ?? 0) / 1_000_000) * outputCostPerMillion;
  return {
    inputCost,
    outputCost,
    totalCost: inputCost + outputCost,
  };
}

export function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `req_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function prettyPrintJsonIfValid(raw: string): { valid: boolean; formatted: string } {
  try {
    const parsed: unknown = JSON.parse(raw.trim());
    return { valid: true, formatted: JSON.stringify(parsed, null, 2) };
  } catch {
    return { valid: false, formatted: raw };
  }
}
