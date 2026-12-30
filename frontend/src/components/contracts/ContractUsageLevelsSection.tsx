import React from 'react';
import type { UsageLevel } from '@/types/Subscription';

function usageNumber(value?: number) {
  return value != null && Number.isFinite(value)
    ? value.toLocaleString('en', { maximumFractionDigits: 10 })
    : '—';
}

function usageLabel(key: string) {
  const label = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .trim();
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default function ContractUsageLevelsSection({
  levels,
}: {
  levels?: Record<string, UsageLevel>;
}): React.JSX.Element {
  const metrics = Object.entries(levels ?? {});
  if (metrics.length === 0)
    return <p className="mt-4 text-[13px] text-(--sub)">No usage recorded.</p>;

  return (
    <div className="usage-grid">
      {metrics.map(([key, { consumed, limit, resetTimeStamp }]) => {
        const known = limit != null && Number.isFinite(limit) && limit >= 0;
        const used = consumed != null && Number.isFinite(consumed);
        const remaining = known && used ? limit - consumed : null;
        const percent = known && limit > 0 && used ? (100 * consumed) / limit : null;
        const tone =
          remaining != null && remaining <= 0
            ? 'exhausted'
            : percent != null && percent >= 75
              ? 'near'
              : 'normal';
        const reset =
          resetTimeStamp && Number.isFinite(Date.parse(resetTimeStamp))
            ? new Date(resetTimeStamp).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                timeZone: 'UTC',
              })
            : null;
        return (
          <section key={key} className="usage-metric" data-tone={tone}>
            <div>
              <h4 title={key}>{usageLabel(key)}</h4>
              {percent != null && (
                <strong>{percent.toLocaleString('en', { maximumFractionDigits: 1 })}% used</strong>
              )}
            </div>
            <div>
              <p>
                <b>{usageNumber(consumed)}</b> {known ? <> / {usageNumber(limit)}</> : 'used'}
              </p>
              <span>
                {remaining == null
                  ? known
                    ? 'Usage unavailable'
                    : 'Limit unavailable'
                  : remaining < 0
                    ? usageNumber(-remaining) + ' over limit'
                    : remaining === 0
                      ? 'Limit reached'
                      : usageNumber(remaining) + ' remaining'}
              </span>
            </div>
            {percent != null && (
              <div className="usage-track" aria-hidden>
                <div
                  className="distribution-bar"
                  style={{ width: Math.max(0, Math.min(100, percent)) + '%' }}
                />
              </div>
            )}
            <div>
              {reset && <span>Reset date · {reset} UTC</span>}
              {tone === 'near' && <b>Approaching limit</b>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
