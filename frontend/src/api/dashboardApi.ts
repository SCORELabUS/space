import axios from '@/lib/axios';
import type { Analytic } from '@/types/Analytics';

async function report(apiKey: string, metric: 'api-calls' | 'evaluations') {
  const { data } = await axios.get<Analytic>('/analytics/' + metric, {
    headers: { 'x-api-key': apiKey },
    timeout: 8000,
  });
  return data;
}
export const getApiCallsStats = (apiKey: string) => report(apiKey, 'api-calls');
export const getEvaluationsStats = (apiKey: string) => report(apiKey, 'evaluations');
