import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { OrganizationContext } from './organization';
import { getOrganization } from '@/api/organizations/organizationsApi';
import type { Organization } from '@/types/Organization';

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const [currentOrganization, setCurrentOrganization] = useState<Organization | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [isLoading, setLoading] = useState(true);
  const request = useRef({ sequence: 0 });

  useEffect(() => {
    // Keep only the selection. Membership and credentials must come from the current session.
    localStorage.removeItem('organizations');
    if (currentOrganization) localStorage.setItem('currentOrganizationId', currentOrganization.id);
    const guard = request.current;
    return () => {
      guard.sequence++;
    };
  }, [currentOrganization]);

  const value = useMemo(
    () => ({
      currentOrganization,
      organizations,
      isLoading,
      setCurrentOrganization,
      setOrganizations,
      setLoading,
      async loadOrganization(key: string, id: string) {
        const sequence = ++request.current.sequence;
        const organization = await getOrganization(key, id);
        if (sequence !== request.current.sequence || organization.id !== id)
          throw new Error('Organization changed');
        setOrganizations(previous =>
          previous.some(item => item.id === id)
            ? previous.map(item => (item.id === id ? organization : item))
            : [...previous, organization]
        );
        setCurrentOrganization(organization);
      },
    }),
    [currentOrganization, organizations, isLoading]
  );

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}
