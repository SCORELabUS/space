import type { AddOn } from '@/types/Services';
import { addOnError, availableTo, type Choice } from '@/lib/playground';

export default function ScenarioAddOns({
  label,
  choice,
  update,
  options,
  original,
}: {
  label: string;
  choice: Choice;
  update: (v: Choice) => void;
  options: Record<string, AddOn>;
  original: Choice;
}) {
  const names = [...new Set([...Object.keys(options), ...Object.keys(choice.addOns ?? {})])];
  if (!names.length) return null;
  return (
    <fieldset className="mt-4 min-w-0 border-t border-(--rule) pt-3">
      <legend className="float-left mb-2 w-full text-sm font-semibold">Add-ons</legend>
      {names.map(name => {
        const addon = options[name];
        const selected = choice.addOns?.[name];
        const enabled = selected !== undefined;
        const {
          minQuantity: min = 1,
          maxQuantity: max,
          quantityStep: step = 1,
        } = addon?.subscriptionConstraints ?? {};
        const allowed =
          addon && availableTo(addon, choice.plan) && (!addon.private || !!original.addOns?.[name]);
        const issue = enabled ? addOnError(name, choice, options) : '';
        function change(n?: number) {
          const addOns = { ...choice.addOns };
          if (n === undefined) delete addOns[name];
          else addOns[name] = n;
          update({ ...choice, addOns });
        }
        const extensions = Object.entries(addon?.usageLimitsExtensions ?? {})
          .map(([key, n]) => '+' + n.toLocaleString('en') + ' ' + key)
          .join(' · ');
        return (
          <div className="clear-both py-1" key={name}>
            <div className="flex min-h-10 items-center justify-between gap-2">
              <label className="lab-addon">
                <input
                  type="checkbox"
                  aria-label={name + ' · ' + label}
                  disabled={!enabled && !allowed}
                  checked={enabled}
                  onChange={e => change(e.target.checked ? min || step : undefined)}
                />
                <span>
                  {name}
                  <small className="block text-xs text-(--sub)">
                    {!allowed ? 'Unavailable for this plan' : extensions || addon.description}
                  </small>
                </span>
              </label>
              {enabled && min !== max && (
                <input
                  className="op-input max-w-24"
                  type="number"
                  aria-label={name + ' quantity · ' + label}
                  min={min}
                  max={max ?? undefined}
                  step={step}
                  value={Number.isNaN(selected) ? '' : selected}
                  aria-invalid={!!issue}
                  onChange={e => change(e.target.valueAsNumber)}
                />
              )}
            </div>
            {issue && (
              <p className="text-xs text-(--down)" role="alert">
                {issue}
              </p>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
