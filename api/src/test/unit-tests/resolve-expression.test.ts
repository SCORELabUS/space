import { describe, expect, it } from 'vitest';
import type { LeanPricingFeature, LeanUsageLimit } from '../../main/types/models/Pricing';
import { resolveExpression } from '../../main/utils/feature-evaluation/resolveExpression';

const feature: LeanPricingFeature = {
  name: 'pomodoroTimer', type: 'DOMAIN', valueType: 'BOOLEAN', defaultValue: true, render: 'auto',
};
const daily: LeanUsageLimit = {
  name: 'maxPomodoroTimers', type: 'RENEWABLE', valueType: 'NUMERIC', defaultValue: 3,
  period: { unit: 'DAY', value: 1 }, linkedFeatures: [feature.name],
};
const total: LeanUsageLimit = {
  name: 'total', type: 'NON_RENEWABLE', valueType: 'NUMERIC', defaultValue: 10,
  trackable: true, linkedFeatures: ['other', feature.name],
};
const enabled = "pricingContext['features']['pomodoroTimer']";
const limited = enabled + " && subscriptionContext['maxPomodoroTimers'] < pricingContext['usageLimits']['maxPomodoroTimers']";

describe('resolveExpression', () => {
  it('requires every linked tracked numeric limit in pricing order', () => {
    expect(resolveExpression(feature, undefined, false)).toBe(enabled);
    expect(resolveExpression(feature, { daily }, true)).toBe(limited);
    expect(resolveExpression(feature, { daily, total }, false)).toBe(
      limited + " && subscriptionContext['total'] < pricingContext['usageLimits']['total']"
    );
  });

  it('ignores untracked, unrelated and non-numeric limits', () => {
    expect(resolveExpression(feature, {
      seats: { ...total, trackable: false },
      duration: { ...total, trackable: undefined },
      missing: { ...daily, linkedFeatures: undefined },
      other: { ...daily, linkedFeatures: ['other'] },
      flag: { ...daily, valueType: 'BOOLEAN' },
    }, false)).toBe(enabled);
  });

  for (const server of [false, true]) {
    for (const expression of [undefined, '', '  ', ' client ']) {
      for (const serverExpression of [undefined, '', '  ', ' server ']) {
        it(`server=${server}, input=${JSON.stringify([expression, serverExpression])}`, () => {
          const actual = resolveExpression({ ...feature, expression, serverExpression }, { daily }, server);
          expect(actual).toBe(server && serverExpression === ' server ' ? serverExpression :
            expression === ' client ' ? expression : limited);
        });
      }
    }
  }

  it.each(['TEXT', 'NUMERIC'] as const)('needs an explicit decision for %s', valueType => {
    expect(resolveExpression({ ...feature, valueType }, undefined, false)).toBeUndefined();
    expect(resolveExpression({ ...feature, valueType, expression: enabled }, undefined, false)).toBe(enabled);
  });

  it.each(["'", '\\', '\n', '\r', '\u2028', '\u2029'])('rejects unsafe names containing %j', char => {
    const name = 'bad' + char;
    expect(resolveExpression({ ...feature, name }, undefined, true)).toBeUndefined();
    expect(resolveExpression(feature, { daily, bad: { ...total, name } }, false)).toBeUndefined();
  });
});
