export interface Favorite {
  path: string;
  label: string;
  type: 'Organization' | 'Services' | 'Contracts' | 'Saved view';
}

export function favoriteOrganization(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return;
  const { path, label, type } = value as Favorite;
  if (typeof label !== 'string' || !label.trim() || label.length > 256 ||
      typeof path !== 'string' || path.length > 4096 || /[\\#\s]/.test(path) ||
      !['Organization', 'Services', 'Contracts', 'Saved view'].includes(type)) return;
  const match = /^\/organizations\/([a-f\d]{24})(?:\/(?:services(?:\/[^/?]+)?|contracts\/[^/?]+))?(?:\?.*)?$/.exec(path);
  if (!match || new URL(path, 'https://space.invalid').pathname !== path.split('?')[0]) return;
  return match[1];
}
