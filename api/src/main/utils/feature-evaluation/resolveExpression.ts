import type { LeanPricingFeature, LeanUsageLimit } from '../../types/models/Pricing';
import { mustBeTracked } from '../contracts/mustBeTracked';

// Names are interpolated into single-quoted literals evaluated as JavaScript.
const unsafeName = /['\\\r\n\u2028\u2029]/;

export function resolveExpression(
  feature: LeanPricingFeature,
  limits: Record<string, LeanUsageLimit> | undefined,
  server: boolean
): string | undefined {
  if (server && feature.serverExpression?.trim()) return feature.serverExpression;
  if (feature.expression?.trim()) return feature.expression;
  if (feature.valueType !== 'BOOLEAN' || unsafeName.test(feature.name)) return undefined;

  const conditions = [`pricingContext['features']['${feature.name}']`];
  for (const limit of Object.values(limits ?? {})) {
    if (limit.valueType !== 'NUMERIC' || !mustBeTracked(limit) ||
        !limit.linkedFeatures?.includes(feature.name)) continue;
    if (unsafeName.test(limit.name)) return undefined;
    conditions.push(`subscriptionContext['${limit.name}'] < pricingContext['usageLimits']['${limit.name}']`);
  }
  return conditions.join(' && ');
}
