import type { UserContact } from '@/types/Subscription';

interface Props {
  userContact: UserContact & { phone?: string };
  userId: string;
}

export default function ContractUserSection({ userContact, userId }: Props) {
  const { firstName, lastName, username, email, phone } = userContact;
  return (
    <section className="panel p-4 sm:p-5">
      <h2>Customer</h2>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-right font-medium [&>dt]:text-left [&>dt]:font-normal [&>dt]:text-(--sub)">
        <dt>First name</dt>
        <dd>{firstName || '—'}</dd>
        <dt>Last name</dt>
        <dd>{lastName || '—'}</dd>
        <dt>Username</dt>
        <dd>{username || '—'}</dd>
        <dt>Email</dt>
        <dd>{email || '—'}</dd>
        {phone && (
          <>
            <dt>Phone</dt>
            <dd>{phone}</dd>
          </>
        )}
        <dt>User ID</dt>
        <dd className="select-all font-mono text-[13px]">{userId}</dd>
      </dl>
    </section>
  );
}
