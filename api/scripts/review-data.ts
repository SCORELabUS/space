// Synthetic fixtures for the standalone local review. Pure generation, no database or file writes.
import { Types } from 'mongoose';
import yaml from 'js-yaml';
import { retrievePricingFromText } from 'pricing4ts/server';
import { parsePricingToSpacePricingObject } from '../src/main/utils/pricing-yaml2json';
import { validatePricingData } from '../src/main/services/validation/PricingServiceValidation';
import { functionalHash } from '../src/main/services/sphere/SphereClient';
import { sphereSnapshotYamlPath, uploadedPricingYamlPath } from '../src/main/services/pricingFiles';
import { generateOrganizationApiKey } from '../src/main/utils/users/helpers';

const teams = [
  // Organization, evaluations in 30 days, change %, contracts and services.
  ['Norte Labs', 381524, 24.5, 362, 6], ['Vértice', 294380, 11.4, 291, 4],
  ['Lunar Systems', 214692, -6.8, 245, 5], ['Pulso Digital', 147856, 18.2, 198, 3],
  ['Meridiano', 98642, 8.1, 103, 5], ['Ágora Cloud', 70115, 32.8, 97, 3],
  ['Grafo', 46225, -3.7, 81, 4], ['Delta Studio', 28400, 12.2, 68, 2],
  ['Faro', 12116, 6.2, 52, 3], ['Matriz', 931, 0, 23, 2],
  ['Arcada', 0, 0, 16, 1], ['Estuario', null, 0, 8, 2],
] as const;
const products = ['atlas api', 'studio', 'relay', 'vault', 'flow', 'insights'];
const people = [
  'Marta Vega', 'Daniel Soler', 'Inés Castro', 'Lucía Pardo', 'Bruno Nieto', 'Mar López',
  'Hugo Mora', 'Irene Vidal', 'Sara Campos', 'Diego Torres', 'Nerea Ruiz', 'Guillermo Beltrán',
  'Andrea Marín', 'Manuel Méndez', 'María Cano', 'Julia Martín', 'Luis Ríos', 'Lucas Gil',
  'Laura Costa', 'Pedro Luna',
].map(name => name.split(' '));
const plans = ['Pro', 'Business', 'Starter'] as const;
const limits = { Starter: 1000, Pro: 10000, Business: 50000 };
const dayMs = 86_400_000;

function pricingFor(name: string, version: string, createdAt: Date) {
  const text = yaml.dump({
    saasName: name, version, createdAt: createdAt.toISOString().slice(0, 10), syntaxVersion: '3.1', currency: 'EUR',
    features: {
      requests: { type: 'DOMAIN', defaultValue: true, valueType: 'BOOLEAN', description: 'Process requests', expression: "pricingContext['features']['requests'] && subscriptionContext['requestsPerMonth'] < pricingContext['usageLimits']['requestsPerMonth']" },
      auditLog: { type: 'MANAGEMENT', defaultValue: false, valueType: 'BOOLEAN', description: 'Review past changes', expression: "pricingContext['features']['auditLog']" },
      prioritySupport: { type: 'SUPPORT', defaultValue: false, valueType: 'BOOLEAN', description: 'Priority support', expression: "pricingContext['features']['prioritySupport']" },
    },
    usageLimits: {
      requestsPerMonth: { type: 'RENEWABLE', valueType: 'NUMERIC', defaultValue: limits.Starter, unit: 'requests',
        period: { value: 1, unit: 'MONTH' }, linkedFeatures: ['requests'] },
    },
    plans: Object.fromEntries(Object.entries(limits).map(([plan, total], i) => [plan, {
      price: [0, version === '2.0' ? 49 : 39, 119][i], unit: '/month',
      features: { requests: { value: true }, auditLog: { value: i > 0 }, prioritySupport: { value: i > 1 } },
      usageLimits: { requestsPerMonth: { value: total } },
    }])),
    addOns: { ExtraRequests: { price: 9, unit: '/month', usageLimitsExtensions: { requestsPerMonth: { value: 5000 } } } },
  });
  const pricing = parsePricingToSpacePricingObject(retrievePricingFromText(text));
  const errors = validatePricingData(pricing);
  if (errors.length) throw new Error(errors.join(', '));
  return { text, pricing };
}

function serviceFor(organizationId: string, name: string, linked: boolean, now: Date) {
  const _id = new Types.ObjectId();
  const pricingId = new Types.ObjectId().toString();
  const permanentUrl = 'http://127.0.0.1:3076/p/' + pricingId;
  const versions = (linked ? ['2.0'] : ['2.0', '1.0']).map((version, index) => {
    const { text, pricing } = pricingFor(name, version, new Date(+now - (45 + index * 120) * dayMs));
    const target = {
      versionId: new Types.ObjectId().toString(), version,
      contentHash: functionalHash(text), createdAt: new Date(pricing.createdAt).toISOString(),
    };
    const yamlPath = linked ? sphereSnapshotYamlPath(String(_id), target.versionId)
      : uploadedPricingYamlPath([organizationId, name.replaceAll(' ', '-'), version].join('-') + '.yaml');
    return {
      text, target,
      pricing: {
        ...pricing, _id: new Types.ObjectId(), _organizationId: organizationId, _serviceName: name, yamlPath,
        sphere: linked ? { serviceId: String(_id), pricingId, permanentUrl, ...target } : undefined,
      },
    };
  });
  const target = versions[0].target;
  const service = {
    _id, organizationId, name, disabled: false, source: linked ? 'sphere' : 'manual',
    defaultVersion: linked ? undefined : target.version,
    activePricings: Object.fromEntries(versions.map(({ pricing }) => [pricing.version, { id: pricing._id }])),
    archivedPricings: {},
    sphere: linked ? {
      name: 'Atlas API', pricingId, permanentUrl, target, policy: 'all_last', revision: 1,
      pollIntervalMinutes: 5, status: 'blocked', lastCheckedAt: new Date(+now - 720000),
      lastSyncedAt: new Date(target.createdAt), migrated: 0, replaced: 0,
      error: 'Review example: the new pricing changes requests to credits. Existing contracts still use version 2.0.',
    } : undefined,
  };
  return { service, versions };
}

function contractFor(organizationId: string, names: string[], i: number, today: number) {
  const firstName = people[i % people.length][0];
  const lastName = people[(i + Math.floor(i / people.length)) % people.length][1];
  const username = (firstName + '.' + lastName).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const service = names[i % names.length];
  const plan = plans[(i + Math.floor(i / names.length)) % plans.length];
  const expired = i % 11 === 5;
  const endDate = new Date(today + (expired ? -(i % 7 + 1) : (i * 3 + 8) % 27 + 1) * dayMs);
  const startDate = new Date(+endDate - 30 * dayMs);
  const services = [service];
  if (i % 8 === 0 && names.length > 1 && service !== names[1]) services.push(names[1]);
  return {
    organizationId, userContact: { userId: username, username, firstName, lastName, email: username + '@example.test' },
    billingPeriod: { startDate, endDate, autoRenew: !expired && i % 3 !== 1, renewalDays: 30 },
    contractedServices: Object.fromEntries(services.map(key => [key, i % 5 === 3 && key !== products[0] ? '1_0' : '2_0'])),
    subscriptionPlans: Object.fromEntries(services.map(key => [key, key === service ? plan : 'Starter'])),
    subscriptionAddOns: Object.fromEntries(services.map(key => [key, key === service && i % 4 === 2 ? { ExtraRequests: 1 } : {}])),
    usageLevels: Object.fromEntries(services.map(key => [key, { requestsPerMonth: {
      consumed: key !== service ? 240 : i === 0 && plan === 'Pro' ? 8640 : (i * 843 + 157) % limits[plan],
      resetTimeStamp: endDate,
    } }])),
  };
}

function spread(total: number, index: number, paused: number) {
  const weights = Array.from({ length: 30 }, (_, i) => i >= 30 - paused ? 0
    : 40 + i * 0.65 + Math.sin(i * 1.75 + index) * 9 + Math.cos(i * 0.9 + index * 1.5) * 8);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const values = weights.map(value => Math.floor(value / sum(weights) * total));
  values[0] += total - sum(values);
  return values;
}

// Keep the daily total and the final event intact while simulating intraday traffic.
export function reviewMinutes(date: string, total: number, last: Date | null, index: number) {
  const minuteStart = new Date(date);
  const minutes: Record<string, number> = {};
  if (total && last) {
    const end = Math.floor((+last - +minuteStart) / 60_000);
    const weights = Array.from({ length: Math.floor(end / 15) + 1 },
      (_, i) => 12 - 7 * Math.cos(i * Math.PI / 48) + 3 * Math.sin(i + index));
    const sum = weights.reduce((a, b) => a + b, 0);
    let remaining = total;
    weights.slice(0, -1).forEach((w, i) => {
      const count = Math.floor(w / sum * total);
      if (count) minutes[i * 15] = count;
      remaining -= count;
    });
    minutes[end] = remaining;
  }
  return { minuteStart, minutes };
}

export function reviewData(now = new Date()) {
  const today = Math.floor(+now / dayMs) * dayMs;
  const scopes = ['ALL', 'MANAGEMENT', 'EVALUATION'];
  const fixtures = teams.map(([name, evaluations, delta, count, size], index) => {
    const _id = new Types.ObjectId();
    const organizationId = String(_id);
    const organization = {
      _id, name, owner: 'admin', default: index === 0,
      apiKeys: scopes.map(scope => ({ key: generateOrganizationApiKey(), scope })),
      members: [
        { username: 'manager', role: 'MANAGER' }, { username: 'evaluator', role: 'EVALUATOR' },
      ].slice(0, index === 0 ? 2 : index < 3 ? 1 : 0),
    };
    const names = products.slice(0, size);
    const catalog = names.map((product, i) => serviceFor(organizationId, product, index === 0 && i === 0, now));
    const contracts = Array.from({ length: count }, (_, i) => contractFor(organizationId, names, i, today));
    const values = evaluations === null ? [] : [
      ...spread(index === 9 ? 0 : Math.round(evaluations / (1 + delta / 100)), index + 3, 0),
      ...spread(evaluations, index, index === 9 ? 11 : index === 8 ? 2 : 0),
    ];
    const activity = values.map((n, i) => {
      const midnight = today - (60 - i) * dayMs;
      const date = new Date(midnight).toISOString().slice(0, 10);
      return {
        _id: organizationId + ':' + date, organizationId, date, complete: true,
        evaluations: n, lastEvaluationAt: n ? new Date(midnight + dayMs - (index + 1) * 120000) : null,
      };
    });
    if (evaluations !== null) {
      const lastEvaluationAt = index < 8 ? new Date(Math.max(today, +now - 120000 * 2 ** index)) : null;
      const date = new Date(today).toISOString().slice(0, 10);
      const countToday = lastEvaluationAt ? Math.max(1, Math.round(evaluations / 30 * (+lastEvaluationAt - today) / dayMs)) : 0;
      activity.push({ _id: organizationId + ':' + date, organizationId, date, complete: false, evaluations: countToday, lastEvaluationAt });
    }
    for (const row of activity.slice(-3)) {
      Object.assign(row, reviewMinutes(row.date, row.evaluations, row.lastEvaluationAt, index));
    }
    return { organization, catalog, contracts, activity };
  });
  const analytics = Array.from({ length: 6 }, (_, i) => {
    const date = new Date(today - (6 - i) * dayMs).toISOString().slice(0, 10);
    const evaluations = fixtures.reduce((n, org) => n + (org.activity.find(day => day.date === date)?.evaluations ?? 0), 0);
    return { date, evaluations, apiCalls: Math.round(evaluations * 1.48 + 2100) };
  });
  return { fixtures, analytics };
}
