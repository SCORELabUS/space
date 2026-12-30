import { useEffect } from 'react';
import { Link, useOutletContext } from 'react-router';
import { FiHome } from 'react-icons/fi';
import AccessLayout from '@/layouts/background';
import SpaceCard from '@/components/space-card';

export default function NotFoundPage() {
  const standalone = useOutletContext() === null;
  useEffect(() => {
    document.title = 'Page not found · SPACE';
  }, []);
  const content = (
    <>
      <div>
        <p className="mb-2 font-mono text-sm text-(--sub)">404</p>
        <h1>Page not found</h1>
        <p className="mt-3 text-(--sub)">
          This page may have moved, or you may need permission to open it.
        </p>
      </div>
      <Link className="btn btn-primary cursor-pointer justify-self-start" to="/">
        <FiHome />
        Go to home
      </Link>
    </>
  );
  return standalone ? (
    <AccessLayout>
      <SpaceCard>{content}</SpaceCard>
    </AccessLayout>
  ) : (
    <div className="panel grid gap-5 p-6">{content}</div>
  );
}
