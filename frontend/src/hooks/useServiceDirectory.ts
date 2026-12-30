import { useEffect, useState } from 'react';
import { getServiceDirectory } from '@/api/services/servicesApi';
import type { RetrievedService } from '@/types/Services';
import { useOrganization } from './useOrganization';
import useAuth from './useAuth';

export function useServiceDirectory(disabled = false) {
  const { user } = useAuth();
  const id = useOrganization().currentOrganization?.id;
  const [services, setServices] = useState<RetrievedService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setServices([]);
    getServiceDirectory(user.apiKey, id, controller.signal, disabled)
      .then(items => {
        if (!controller.signal.aborted) setServices(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, user.apiKey, disabled, attempt]);
  return { services, loading, error, reload: () => setAttempt(value => value + 1) };
}
