import axios from '@/lib/axios';
import type { Subscription } from '../../types/Subscription';

const DEFAULT_TIMEOUT = 8000;

/**
 * Fetch contracts from server. Supports passing a request body (the API declares a GET with requestBody).
 * Returns { data: Subscription[], total?: number }
 */
export async function getContracts(
  apiKey: string,
  organizationId: string,
  params: Record<string, unknown> = {},
  body: unknown = undefined,
  signal?: AbortSignal
): Promise<{ data: Subscription[]; total?: number }> {
  try {
    const response = await axios.request({
      url: `/organizations/${organizationId}/contracts`,
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      params,
      data: body,
      signal,
      timeout: DEFAULT_TIMEOUT,
    });

    const totalHeader = response.headers?.['x-total-count'] ?? response.headers?.['X-Total-Count'];
    const total = totalHeader ? Number(totalHeader) : undefined;
    return { data: response.data as Subscription[], total };
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('Failed to fetch contracts');
  }
}

/**
 * Fetch a specific contract by userId
 */
export async function getContractDetail(
  apiKey: string,
  organizationId: string,
  userId: string,
  includeUsageLimits = false
): Promise<Subscription> {
  try {
    const response = await axios.request({
      url: `/organizations/${organizationId}/contracts/${encodeURIComponent(userId)}`,
      params: includeUsageLimits ? { includeUsageLimits } : undefined,
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      timeout: DEFAULT_TIMEOUT,
    });

    return response.data as Subscription;
  } catch (error) {
    console.error('Failed to fetch contract details', error);
    throw new Error('Failed to fetch contract details');
  }
}
export async function createContract(
  apiKey: string,
  organizationId: string,
  contact: { userId: string; username: string },
  service: string,
  version: string,
  plan: string
) {
  await axios.post(
    '/organizations/' + encodeURIComponent(organizationId) + '/contracts',
    {
      organizationId,
      userContact: contact,
      contractedServices: { [service]: version },
      subscriptionPlans: { [service]: plan },
      subscriptionAddOns: {},
    },
    { headers: { 'x-api-key': apiKey }, timeout: DEFAULT_TIMEOUT }
  );
}
