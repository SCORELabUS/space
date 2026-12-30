import type { LeanUsageLimit } from '../../types/models/Pricing';

export function mustBeTracked(limit: LeanUsageLimit): boolean {
  return Boolean(limit.period) || limit.trackable === true;
}
