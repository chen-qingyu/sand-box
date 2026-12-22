export function formatMissionTime(t: number, options: { signed?: boolean } = {}): string {
  const signed = options.signed ?? true
  const negative = t < 0
  const total = Math.round(Math.abs(t))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  const body = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  if (!signed) return body
  return `${negative ? 'T−' : 'T+'}${body}`
}

export function formatStopwatch(t: number): string {
  const sign = t < 0 ? '−' : '+'
  const tenthsTotal = Math.round(Math.abs(t) * 10)
  const minutes = Math.floor(tenthsTotal / 600)
  const seconds = Math.floor((tenthsTotal % 600) / 10)
  const tenths = tenthsTotal % 10
  return `${sign}${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`
}

export function formatCount(value: number, digits = 0): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export function formatSigned(value: number, digits = 1): string {
  return `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}`
}

export function formatPercent(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`
}

export function clampText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text
}
