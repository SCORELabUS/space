import type { AddOn } from '../types/Services';
import type { Snapshot } from '../api/operations';

export type Choice = { version: string; plan: string; addOns?: Record<string, number> };
export function parseAmounts(values: Record<string, string>) {
  const amounts: Record<string, number> = {};
  for (const [key, raw] of Object.entries(values)) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > Number.MAX_SAFE_INTEGER) return null;
    if (n) amounts[key] = n;
  }
  return amounts;
}
export function compareFeatures(left: Snapshot, right?: Snapshot) {
  const a = new Map(left.decisions.map(d => [d.feature, d]));
  const b = new Map(right?.decisions.map(d => [d.feature, d]));
  return [...new Set([...a.keys(), ...b.keys()])].map(feature => {
    const first = a.get(feature),
      second = b.get(feature);
    const unknown = first?.reason === 'Unavailable' || second?.reason === 'Unavailable';
    const change = !right
      ? ''
      : unknown
        ? 'Review'
        : !!first?.allowed !== !!second?.allowed
          ? second?.allowed
            ? 'Gained'
            : 'Lost'
          : !first ||
              !second ||
              first.reason !== second.reason ||
              first.exceeded.join() !== second.exceeded.join()
            ? 'Changed'
            : '';
    return { feature, first, second, change };
  });
}
export function sameChoice(a: Choice, b: Choice) {
  const left = a.addOns ?? {},
    right = b.addOns ?? {};
  return (
    a.version === b.version &&
    a.plan === b.plan &&
    Object.keys(left).length === Object.keys(right).length &&
    Object.entries(left).every(([key, n]) => right[key] === n)
  );
}
export function availableTo(addOn: AddOn, plan: string) {
  return (
    !plan ||
    !addOn.availableFor ||
    addOn.availableFor.some(p => p.toLowerCase() === plan.toLowerCase())
  );
}
export function addOnError(name: string, choice: Choice, addons: Record<string, AddOn>) {
  const selected = choice.addOns ?? {};
  const addon = addons[name];
  if (!addon || !availableTo(addon, choice.plan)) return 'Unavailable for this plan';
  const missing = addon.dependsOn?.filter(key => !selected[key]);
  if (missing?.length) return 'Requires ' + missing.join(', ');
  const excluded = addon.excludes?.filter(key => selected[key]);
  if (excluded?.length) return 'Incompatible with ' + excluded.join(', ');
  const {
    minQuantity: min = 1,
    maxQuantity,
    quantityStep: step = 1,
  } = addon.subscriptionConstraints ?? {};
  const max = maxQuantity ?? Number.MAX_SAFE_INTEGER;
  const n = selected[name];
  if (!Number.isSafeInteger(n) || n <= 0 || n < min || n > max || (n - min) % step !== 0)
    return (
      'Minimum ' +
      min +
      (max < Number.MAX_SAFE_INTEGER ? ' · Maximum ' + max : '') +
      ' · Step ' +
      step
    );
  return '';
}
