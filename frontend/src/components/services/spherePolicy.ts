import type { Manifest, Policy, SphereConfig } from '@/api/services/sphereApi';

type Scope = 'new' | 'all';
type Selection = 'last' | 'pick';

export function policyFor(scope: Scope, selection: Selection): Policy {
  return `${scope}_${selection}`;
}

export function policyChoices(policy: Policy): { scope: Scope; selection: Selection } {
  return {
    scope: policy.startsWith('all_') ? 'all' : 'new',
    selection: policy.endsWith('_pick') ? 'pick' : 'last',
  };
}

// Changing scope alone must keep the selected release, including a private one.
export function changePolicy(current: SphereConfig, manifest: Manifest, policy: Policy) {
  const latest = manifest.latestVersionId || manifest.versions[0]?.versionId;
  const previousTarget = current.policy.endsWith('_pick') ? current.selectedVersionId : latest;
  const pinned = manifest.versions.find(version => version.versionId === current.selectedVersionId);
  const selectedVersionId = policy.endsWith('_pick') ? (pinned?.versionId ?? latest) : undefined;
  const targetChanged = previousTarget !== (selectedVersionId ?? latest);
  const next: SphereConfig = { ...current, policy, selectedVersionId };
  if (targetChanged) delete next.acceptedSyntaxUpgradeVersionId;
  return { next, targetChanged };
}
