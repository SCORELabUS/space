import axios from '@/lib/axios';

export interface Shortcut {
  label: string;
  path: string;
  type: string;
}
export async function profileFavorites(
  apiKey: string,
  change?: { operation: 'add' | 'remove'; favorite: Shortcut },
  signal?: AbortSignal
) {
  const { data } = await axios.request<Shortcut[]>({
    method: change ? 'PATCH' : 'GET',
    url: '/users/me/favorites',
    data: change,
    headers: { 'x-api-key': apiKey },
    timeout: 8000,
    signal,
  });
  if (!Array.isArray(data)) throw new Error('Could not load favorites');
  return data;
}
