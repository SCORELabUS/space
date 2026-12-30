import React from 'react';

export default function PricingContractCounts({
  counts,
  versions,
  target,
  disabled = false,
  renderCount,
  focusVersion,
}: {
  counts?: { version: string; count: number }[];
  versions: string[];
  target: string;
  disabled?: boolean;
  renderCount?: (version: string, count: number) => React.ReactNode;
  focusVersion?: string | null;
}): React.JSX.Element {
  const rows = [...new Set([target, ...versions, ...(counts ?? []).map(row => row.version)])]
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  const byVersion = new Map(counts?.map(row => [row.version, row.count]));
  const total = counts?.reduce((sum, row) => sum + row.count, 0);

  return (
    <section aria-label="Contracts by pricing version" className="panel text-sm text-(--ink)">
      <div className="panel-heading">
        <h2>Contracts by pricing version</h2>
        {total !== undefined && (
          <span className="status-tag neutral">
            {total.toLocaleString()} {total === 1 ? 'contract' : 'contracts'}
          </span>
        )}
      </div>
      {counts === undefined ? (
        <p role="status" className="p-4 text-(--sub) sm:px-5">
          Contract counts are unavailable. Refresh the page or try again later.
        </p>
      ) : (
        <>
          <p className="px-4 py-3 text-[13px] text-(--sub) sm:px-5">
            {total === 0
              ? 'No contracts currently use this service.'
              : 'Includes expired contracts. Counts refresh automatically.'}
          </p>
          {rows.length > 0 && (
            <div className="max-h-80 overflow-auto rounded-b-[inherit]">
              <table className="w-full text-left">
                <caption className="sr-only">
                  Number of contracts assigned to each pricing version, including expired contracts
                </caption>
                <thead className="sticky top-0 bg-(--soft) text-[13px] text-(--sub)">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium sm:px-5">
                      Pricing version
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium sm:px-5">
                      Contracts
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--rule)">
                  {rows.map(version => (
                    <tr key={version} data-version-focus={focusVersion === version}>
                      <th scope="row" className="px-4 py-3 font-medium sm:px-5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-mono wrap-anywhere">v{version}</span>
                          {version === target && (
                            <span className={`status-tag${disabled ? ' neutral' : ''}`}>
                              {disabled ? 'Applied target' : 'New contracts'}
                            </span>
                          )}
                        </span>
                      </th>
                      <td className="px-4 py-3 text-right tabular-nums sm:px-5">
                        {renderCount
                          ? renderCount(version, byVersion.get(version) ?? 0)
                          : (byVersion.get(version) ?? 0).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
