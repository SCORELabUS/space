import { Link, type LinkProps } from 'react-router';
import { useOrganization } from '@/hooks/useOrganization';
import { workspaceUrl } from '@/lib/navigation';

export default function WorkspaceLink({ to, ...props }: LinkProps) {
  const { currentOrganization } = useOrganization();
  return (
    <Link {...props} to={typeof to === 'string' ? workspaceUrl(currentOrganization?.id, to) : to} />
  );
}
