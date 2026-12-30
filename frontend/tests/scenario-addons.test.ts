import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameChoice, addOnError, availableTo } from '../src/lib/playground';

const current = { version: '1', plan: 'Pro', addOns: { pack: 2, base: 1 } };
const pack = {
  name: 'pack',
  price: 10,
  availableFor: ['Pro'],
  dependsOn: ['base'],
  excludes: ['trial'],
  subscriptionConstraints: { minQuantity: 2, maxQuantity: 8, quantityStep: 2 },
};
test('comparison accounts for quantities independently of selection order', () => {
  assert.ok(sameChoice(current, { ...current, addOns: { base: 1, pack: 2 } }));
  assert.ok(!sameChoice(current, { ...current, addOns: { base: 1, pack: 4 } }));
  assert.ok(!sameChoice(current, { ...current, addOns: {} }));
});
test('quantity, plan, dependencies and exclusions are checked before evaluating', () => {
  assert.equal(addOnError('pack', current, { pack }), '');
  assert.ok(availableTo(pack, 'pro'));
  assert.ok(!availableTo(pack, 'Starter'));
  for (const n of [0, 1, 3, 9, 10, NaN])
    assert.match(
      addOnError('pack', { ...current, addOns: { base: 1, pack: n } }, { pack }),
      /Minimum/
    );
  assert.match(addOnError('pack', { ...current, addOns: { pack: 2 } }, { pack }), /Requires/);
  assert.match(
    addOnError('pack', { ...current, addOns: { pack: 2, base: 1, trial: 1 } }, { pack }),
    /Incompatible/
  );
});
