import { useEffect, useMemo, useState } from 'react';
import { getContracts } from '@/api/contracts/contractsApi';
import { breakdown, contractQuery, countSubscriptions } from '@/lib/contracts';
import type { Subscription } from '@/types/Subscription';

interface Result {
  rows: Subscription[];
  total: number;
  distribution: ReturnType<typeof breakdown>;
}

export default function useContracts(
  apiKey: string,
  organizationId: string | undefined,
  params: URLSearchParams
) {
  const query = useMemo(() => contractQuery(params), [params]);
  const [result, setResult] = useState<Result>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!organizationId) return;
    const controller = new AbortController();
    const { signal } = controller;
    const { filters, analysis, page, limit } = query;
    async function load(id: string) {
      const fetchPage = (page: number) =>
        getContracts(
          apiKey,
          id,
          { ...filters, page, limit: analysis ? 100 : limit },
          undefined,
          signal
        );
      const { data, total = data.length } = await fetchPage(analysis ? 1 : page);
      const distribution = breakdown();
      if (analysis) {
        countSubscriptions(distribution, data, filters);
        for (let i = 2; !signal.aborted && (i - 1) * 100 < total; i++) {
          const batch = await fetchPage(i);
          if (!batch.data.length) break;
          countSubscriptions(distribution, batch.data, filters);
        }
      }
      if (!signal.aborted) setResult({ rows: data, total, distribution });
    }
    setLoading(true);
    setError(false);
    const timer = setTimeout(
      () => {
        load(organizationId)
          .catch(() => {
            if (!signal.aborted) setError(true);
          })
          .finally(() => {
            if (!signal.aborted) setLoading(false);
          });
      },
      filters.search || filters.plan || filters.addOn ? 240 : 0
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [apiKey, organizationId, query, attempt]);
  return { query, result, loading, error, retry: () => setAttempt(value => value + 1) };
}
