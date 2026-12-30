import { useContext } from 'react';
import { OrganizationContext } from '@/contexts/organization';
import useAuth from './useAuth';

export function useOrganization() {
  const context = useContext(OrganizationContext);
  const { user } = useAuth();
  if (!context) throw new Error('useOrganization must be used within an OrganizationProvider');
  return {
    ...context,
    openOrganization: (id: string) => context.loadOrganization(user.apiKey, id),
  };
}
