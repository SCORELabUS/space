import { IdentityAvatar } from '@/components/auth/identity-avatar/IdentityAvatar';
import { Shortcuts } from '@/components/Shortcuts';
import { useLocation } from 'react-router';
import Link from '@/components/WorkspaceLink';
import {
  FiActivity,
  FiBell,
  FiPlayCircle,
  FiBox,
  FiChevronDown,
  FiChevronRight,
  FiFileText,
  FiGrid,
  FiKey,
  FiLayers,
  FiSettings,
  FiUser,
  FiUsers,
  FiX,
} from 'react-icons/fi';
import { motion } from 'framer-motion';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { currentDestination, navigationFor } from '@/lib/navigation';
import OrganizationMark from '@/components/organizations/OrganizationMark';
import Brand from '@/components/Brand';

const icons = {
  '/': FiGrid,
  '/contracts/dashboard': FiFileText,
  '/services': FiLayers,
  '/playground': FiPlayCircle,
  '/activity': FiBell,
  '/members': FiUsers,
  '/api-keys': FiKey,
  '/organization-settings': FiSettings,
  '/organizations': FiBox,
  '/users': FiUser,
  '/instance-monitoring': FiActivity,
  '/settings': FiUser,
};

interface Props {
  selectOrganization: () => void;
  close?: () => void;
  compact?: boolean;
}
export default function Sidebar({ selectOrganization, close, compact }: Props) {
  const { user } = useAuth();
  const { currentOrganization: organization } = useOrganization();
  const { pathname } = useLocation();
  const selected = currentDestination(pathname);
  const name = user.displayName || user.identityAlias || user.username;
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(word => Array.from(word)[0])
    .join('')
    .toUpperCase();
  const items = navigationFor(user.role);
  return (
    <>
      <div className="rail-logo">
        <Link className="cursor-pointer" to="/" onClick={close} aria-label="SPACE overview">
          <Brand />
        </Link>
        {close && (
          <button
            className="icon-button cursor-pointer"
            aria-label="Close navigation"
            onClick={close}
          >
            <FiX />
          </button>
        )}
      </div>
      <button
        className="org-picker cursor-pointer"
        type="button"
        onClick={selectOrganization}
        aria-label={`Switch organization · ${organization?.name || 'Select organization'}`}
        title={organization?.name || 'Select organization'}
      >
        {organization ? (
          <OrganizationMark
            logo={organization.logo}
            icon={organization.icon}
            name={organization.name}
            className="size-7"
          />
        ) : (
          <FiBox />
        )}
        <span className="rail-copy flex-1 truncate text-left">
          {organization?.name || 'Select organization'}
        </span>
        <FiChevronDown className="rail-copy" />
      </button>
      <nav className="flex-1" aria-label="Main navigation">
        {['Workspace', 'Organization', 'Administration'].map(group => {
          const links = items.filter(i => i.group === group);
          if (!links.length) return null;
          return (
            <div key={group}>
              <div className="rail-group">{group}</div>
              {links.map(({ label, path }) => {
                const Icon = icons[path];
                const active = selected.path === path;
                return (
                  <Link
                    key={path}
                    to={path}
                    onClick={close}
                    aria-label={label}
                    aria-current={active ? 'page' : undefined}
                    title={compact ? label : undefined}
                    className="rail-link cursor-pointer"
                  >
                    {active && (
                      <motion.span
                        aria-hidden
                        layoutId={close ? 'mobile-active' : 'rail-active'}
                        className="rail-highlight"
                        transition={{ type: 'spring', stiffness: 470, damping: 40 }}
                      />
                    )}
                    <Icon aria-hidden />
                    <span className="rail-copy">{label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
        {!compact && <Shortcuts close={close} />}
      </nav>
      <Link
        to="/settings"
        onClick={close}
        title="Profile settings"
        className="rail-account cursor-pointer"
      >
        <span className="sr-only">Profile settings for </span>
        <IdentityAvatar className="account-mark" fallback={initials || <FiUser />} />
        <span className="rail-copy min-w-0 flex-1">
          <strong className="block truncate">{name}</strong>
          <small className="block truncate">
            {user.role === 'ADMIN'
              ? 'Platform admin'
              : user.identityAlias
                ? '@' + user.identityAlias
                : 'Profile settings'}
          </small>
        </span>
        <FiChevronRight className="rail-copy" />
      </Link>
    </>
  );
}
