import { createContext, type Dispatch, type SetStateAction } from 'react';
import type { Organization } from '@/types/Organization';

export interface OrganizationContextType {
  currentOrganization: Organization | null;
  organizations: Organization[];
  setCurrentOrganization: Dispatch<SetStateAction<Organization | null>>;
  setOrganizations: Dispatch<SetStateAction<Organization[]>>;
  loadOrganization: (key: string, id: string) => Promise<void>;
  isLoading: boolean;
  setLoading: Dispatch<SetStateAction<boolean>>;
}

export const OrganizationContext = createContext<OrganizationContextType | undefined>(undefined);
