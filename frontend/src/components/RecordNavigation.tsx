import { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { getContracts } from '@/api/contracts/contractsApi';
import { contractId, contractQuery } from '@/lib/contracts';
import { workspaceUrl } from '@/lib/navigation';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';

export interface Sequence {
  ids: string[];
  page: number;
  limit: number;
  total: number;
  orgId: string;
}
export default function RecordNavigation({ id, back }: { id: string; back: string }) {
  const { state } = useLocation();
  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const sequence: Sequence = state?.sequence;
  if (
    !sequence ||
    !currentOrganization ||
    currentOrganization.id !== sequence.orgId ||
    !sequence.ids.includes(id)
  )
    return null;
  const { ids, page, limit, total, orgId } = sequence;
  const service = back.startsWith('/services');
  const position = ids.indexOf(id) + (service ? 0 : (page - 1) * limit);
  async function move(step: number) {
    const controller = new AbortController();
    pending.current = controller;
    const next = position + step;
    const targetPage = Math.floor(next / limit) + 1;
    const query = new URLSearchParams(back.split('?')[1]);
    let batch = ids;
    setBusy(true);
    setFailed(false);
    try {
      if (!service && targetPage !== page) {
        const response = await getContracts(
          user.apiKey,
          orgId,
          { ...contractQuery(query).filters, page: targetPage, limit },
          undefined,
          controller.signal
        );
        batch = response.data.map(contractId);
      }
      const target = batch[service ? next : next % limit];
      if (!target) throw new Error();
      if (targetPage !== page) {
        if (targetPage === 1) query.delete('page');
        else query.set('page', String(targetPage));
      }
      const from =
        targetPage === page ? back : back.split('?')[0] + (query.size ? '?' + query : '');
      navigate(
        workspaceUrl(orgId, (service ? '/services/' : '/contracts/') + encodeURIComponent(target)),
        {
          replace: true,
          state: { from, sequence: { ...sequence, ids: batch, page: targetPage }, direction: step },
        }
      );
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <nav className="record-nav" aria-label="Browse results">
      {failed && <span role="alert">Could not load record. Try again.</span>}
      <button
        className="icon-button cursor-pointer"
        aria-label="Previous record"
        disabled={busy || position === 0}
        onClick={() => move(-1)}
      >
        <FiChevronLeft />
      </button>
      <span aria-live="polite">
        {position + 1} of {total}
      </span>
      <button
        className="icon-button cursor-pointer"
        aria-label="Next record"
        disabled={busy || position + 1 >= total}
        onClick={() => move(1)}
      >
        <FiChevronRight />
      </button>
    </nav>
  );
}
