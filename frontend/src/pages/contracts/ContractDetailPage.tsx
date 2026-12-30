import { SaveLocation } from '@/components/Shortcuts';
import RecordNavigation from '@/components/RecordNavigation';
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import Link from '@/components/WorkspaceLink';
import { FiArrowLeft } from 'react-icons/fi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { getContractDetail } from '@/api/contracts/contractsApi';
import { backToList } from '@/lib/navigation';
import { remember } from '@/lib/workspace';
import { contactName, contractId, inForce, subscriptions } from '@/lib/contracts';
import type { Subscription } from '@/types/Subscription';
import ContractUserSection from '@/components/contracts/ContractUserSection';
import ContractServicesSection from '@/components/contracts/ContractServicesSection';
import ContractBillingSection from '@/components/contracts/ContractBillingSection';
import ContractAddOnsSection from '@/components/contracts/ContractAddOnsSection';

import './contracts.css';

export default function ContractDetailPage() {
  const { userId } = useParams<{ userId: string }>();
  const back = backToList('/contracts/dashboard', useLocation().state?.from);
  const { user, isAuthenticated } = useAuth();
  const { currentOrganization } = useOrganization();
  const [attempt, setAttempt] = useState(0);

  return (
    <>
      <div className="record-links">
        {' '}
        <Link to={back} state={{ restore: true }} className="back-link text-link cursor-pointer">
          <FiArrowLeft aria-hidden /> Back to contracts
        </Link>
        <RecordNavigation id={userId ?? ''} back={back} />
      </div>
      {isAuthenticated && userId && currentOrganization?.id ? (
        <ContractDetails
          key={JSON.stringify([user.username, currentOrganization.id, userId, attempt])}
          userId={userId}
          organizationId={currentOrganization.id}
          organizationName={currentOrganization.name}
          back={back}
          retry={() => setAttempt(n => n + 1)}
        />
      ) : (
        <p className="panel p-5" role="alert">
          Open an organization to view this contract.
        </p>
      )}
    </>
  );
}

interface DetailsProps {
  userId: string;
  organizationId: string;
  organizationName: string;
  back: string;
  retry: () => void;
}

function ContractDetails({ userId, organizationId, organizationName, back, retry }: DetailsProps) {
  const {
    user: { username, apiKey },
  } = useAuth();
  const [contract, setContract] = useState<Subscription | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getContractDetail(apiKey, organizationId, userId, true)
      .then(data => {
        if (cancelled) return;
        if (!data?.userContact) {
          setFailed(true);
          return;
        }
        remember(username, organizationId, { type: 'contract', id: userId });
        setContract(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [username, apiKey, organizationId, userId]);

  if (failed) {
    return (
      <section className="panel p-5">
        <h1 className="text-xl" role="alert">
          Could not load this contract
        </h1>
        <p className="mt-2 mb-4 text-(--sub)">
          Check that the contract belongs to {organizationName} and try again.
        </p>
        <button className="btn btn-secondary cursor-pointer" onClick={retry}>
          Try again
        </button>
      </section>
    );
  }

  if (!contract)
    return (
      <p role="status" className="panel p-5 text-(--sub)">
        Loading contract…
      </p>
    );

  const services = subscriptions(contract);
  const active = inForce(contract);
  return (
    <>
      <header className="page-heading">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1">
            <h1>{contactName(contract) || contractId(contract)}</h1>
            <div className="flex items-center">
              <SaveLocation />
            </div>
          </div>
          <p>
            {contract.userContact.username && '@' + contract.userContact.username + ' · '}
            {organizationName}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            className="btn btn-secondary cursor-pointer"
            to={'/playground?' + new URLSearchParams({ customer: userId })}
          >
            Open playground
          </Link>
          <span className={active ? 'status-tag' : 'status-tag neutral'}>
            {active ? 'Active' : 'Inactive'}
          </span>
        </div>
      </header>
      <div className="overview-panels contract-detail">
        <div className="min-w-0 space-y-5">
          <ContractServicesSection services={services} usageLevels={contract.usageLevels} />
          <ContractAddOnsSection services={services} />
        </div>
        <div className="min-w-0 space-y-5">
          <ContractBillingSection contract={contract} onSaved={retry} />
          <ContractUserSection userContact={contract.userContact} userId={contractId(contract)} />
        </div>
      </div>
      <Link to={back} state={{ restore: true }} className="text-link mt-5 cursor-pointer">
        <FiArrowLeft aria-hidden /> Back to contracts
      </Link>
    </>
  );
}
