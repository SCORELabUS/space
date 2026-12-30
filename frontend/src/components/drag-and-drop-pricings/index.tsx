import type { Pricing } from '@/types/Services';
import { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router';
import { motion } from 'framer-motion';
import {
  FiCheckCircle,
  FiArchive,
  FiMoreVertical,
  FiDownload,
  FiExternalLink,
  FiTrash2,
} from 'react-icons/fi';
import { useCustomConfirm } from '@/hooks/useCustomConfirm';
import { deletePricingVersion, getPricingYaml } from '@/api/services/servicesApi';
import useAuth from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { useCustomAlert } from '@/hooks/useCustomAlert';
import {
  sphereEditorContentUrl,
  sphereEditorFragmentEnabled,
  sphereViewLink,
} from '@/lib/sphereUrl';
import { sphereOpeningPage } from '@/lib/sphereOpeningPage';

interface DragDropPricingsProps {
  activePricings: Pricing[];
  archivedPricings: Pricing[];
  canEdit: boolean;
  canDelete: boolean;
  onMove: (pricing: Pricing, to: 'active' | 'archived' | 'deleted') => void;
}

export default function DragDropPricings({
  activePricings,
  archivedPricings,
  onMove,
  canEdit,
  canDelete,
}: DragDropPricingsProps) {
  const [dragged, setDragged] = useState<null | { pricing: Pricing; from: 'active' | 'archived' }>(
    null
  );
  const [target, setTarget] = useState<string>();
  const [openMenuVersion, setOpenMenuVersion] = useState<string | null>(null);
  const [menuActionLoadingVersion, setMenuActionLoadingVersion] = useState<string | null>(null);
  const { showConfirm, confirmElement } = useCustomConfirm();
  const { showAlert, alertElement } = useCustomAlert();

  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const focusVersion = query.get('version');
  useEffect(() => {
    if (focusVersion)
      document.querySelector('[data-version-focus="true"]')?.scrollIntoView({ block: 'center' });
  }, [focusVersion, activePricings, archivedPricings]);
  const { name: serviceName = '' } = useParams();

  function getAbsoluteUrlFromPath(path: string): string {
    if (path.startsWith('http://') || path.startsWith('https://')) {
      return path;
    }

    const apiBaseUrl = (
      import.meta.env.VITE_SPACE_BASE_URL ?? 'http://localhost:3000/api/v1'
    ).replace(/\/+$/, '');
    const apiOrigin = apiBaseUrl.replace(/\/api\/v1$/, '');
    const withoutPublicPrefix = path.startsWith('public/') ? path.replace(/^public\/+/, '') : path;
    const normalizedPath = withoutPublicPrefix.startsWith('/')
      ? withoutPublicPrefix
      : `/${withoutPublicPrefix}`;

    // The API URL may be relative (/api/v1) in the release image; resolve it against this origin.
    return `${new URL(apiOrigin || '/', window.location.origin).href.replace(/\/+$/, '')}${normalizedPath}`;
  }

  /** Pricings loaded from a URL (not stored by SPACE) have a publicly reachable YAML. */
  function publicYamlUrl(pricing: Pricing): string | null {
    return pricing.url ? getAbsoluteUrlFromPath(pricing.url) : null;
  }

  /**
   * The YAML stored by SPACE (uploaded pricings and SPHERE snapshots). It is not
   * public: it is read with the user's API key through the authorised route.
   */
  async function fetchStoredYaml(pricing: Pricing): Promise<string | null> {
    if (!currentOrganization?.id) {
      await showAlert('Organization not found. Please select an organization and try again.');
      return null;
    }

    try {
      setMenuActionLoadingVersion(pricing.version);
      return await getPricingYaml(
        user.apiKey,
        currentOrganization.id,
        serviceName,
        pricing.version
      );
    } catch (error) {
      await showAlert(
        error instanceof Error ? error.message : 'Failed to retrieve the pricing YAML'
      );
      return null;
    } finally {
      setMenuActionLoadingVersion(null);
    }
  }

  function yamlObjectUrl(yaml: string, type: string): string {
    return window.URL.createObjectURL(new Blob([yaml], { type }));
  }

  function downloadFromObjectUrl(objectUrl: string, fileName: string) {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function downloadYamlFile(url: string, fileName: string): Promise<void> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      downloadFromObjectUrl(objectUrl, fileName);
      window.URL.revokeObjectURL(objectUrl);
    } catch {
      downloadFromObjectUrl(url, fileName);
    }
  }

  async function handleViewYaml(pricing: Pricing) {
    const url = publicYamlUrl(pricing);

    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }

    // Opened before the request, so that popup blockers allow it.
    const viewer = window.open('', '_blank');
    const yaml = await fetchStoredYaml(pricing);

    if (!yaml) {
      viewer?.close();
      return;
    }

    const objectUrl = yamlObjectUrl(yaml, 'text/plain;charset=utf-8');
    if (viewer) {
      viewer.opener = null;
      viewer.location.href = objectUrl;
    } else {
      window.open(objectUrl, '_blank');
    }
    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 60_000);
  }

  async function handleDownloadYaml(pricing: Pricing) {
    const url = publicYamlUrl(pricing);

    if (url) {
      await downloadYamlFile(url, `${pricing.version}.yaml`);
      return;
    }

    const yaml = await fetchStoredYaml(pricing);

    if (!yaml) {
      return;
    }

    const objectUrl = yamlObjectUrl(yaml, 'application/yaml');
    downloadFromObjectUrl(objectUrl, `${pricing.version}.yaml`);
    window.URL.revokeObjectURL(objectUrl);
  }

  /**
   * SPHERE opens SPHERE snapshots through its permanent link (with its own permissions) and
   * pricings defined by an external URL in its editor. Files uploaded to SPACE need the
   * organization's credentials: SPACE reads them and gives SPHERE's editor the content in the
   * URL fragment, which browsers never send to a server. That is only offered when SPHERE's
   * editor reads the fragment (`SPHERE_EDITOR_FRAGMENT=true`).
   */
  function sphereLink(pricing: Pricing) {
    return sphereViewLink(pricing, import.meta.env.SPHERE_PUBLIC_URL, {
      editorFragment: sphereEditorFragmentEnabled(import.meta.env.SPHERE_EDITOR_FRAGMENT),
    });
  }

  /**
   * Uploaded pricings: the YAML is read with the user's API key, which takes a request, and a
   * window opened after it would no longer count as opened by the click, so popup blockers could
   * stop it. The tab is therefore opened blank during the click, detached from SPACE
   * (`opener = null`), given a loading page, and sent to SPHERE once the content is ready, or
   * closed with a message.
   */
  async function handleOpenInSphere(pricing: Pricing) {
    const link = sphereLink(pricing);

    if (!link) {
      return;
    }
    if (link.kind !== 'content') {
      window.open(link.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!currentOrganization?.id) {
      await showAlert('Organization not found. Please select an organization and try again.');
      return;
    }

    // `noopener` would make `window.open` return null, so the opener is cleared by hand.
    const tab = window.open('', '_blank');
    if (!tab) {
      await showAlert(
        'The browser blocked the SPHERE tab. Allow pop-ups for SPACE and try again.',
        'warning'
      );
      return;
    }
    tab.opener = null;
    try {
      // Shown while the YAML is read: inline CSS only, no script, and the version as text.
      tab.document.documentElement.lang = 'en';
      tab.document.documentElement.innerHTML = sphereOpeningPage(pricing.version);
    } catch {
      // Only a courtesy message.
    }

    let yaml: string;
    setMenuActionLoadingVersion(pricing.version);
    try {
      yaml = await getPricingYaml(
        user.apiKey,
        currentOrganization.id,
        serviceName,
        pricing.version
      );
    } catch (error) {
      tab.close();
      await showAlert(
        error instanceof Error ? error.message : 'Failed to retrieve the pricing YAML',
        'danger'
      );
      return;
    } finally {
      setMenuActionLoadingVersion(null);
    }

    const content = sphereEditorContentUrl(link.url, yaml);
    if (!content.ok) {
      tab.close();
      await showAlert(
        content.reason === 'too-large'
          ? `Pricing ${pricing.version} is too large to open in SPHERE (${content.encodedLength.toLocaleString()} encoded characters; the limit is ${content.maxEncodedLength.toLocaleString()}). Download the YAML and use Import in SPHERE's editor.`
          : `Pricing ${pricing.version} has an empty YAML file, so there is nothing to open in SPHERE.`,
        'warning'
      );
      return;
    }
    if (tab.closed) {
      // The user closed the tab while the YAML was being read.
      return;
    }

    // `replace` keeps the blank page out of the tab's history. The content is only in the
    // fragment, which is never sent to SPHERE's servers (nor in the Referer header).
    tab.location.replace(content.url);
  }

  async function remove(pricing: Pricing) {
    if (
      !canDelete ||
      !currentOrganization ||
      !(await showConfirm(
        `Delete version ${pricing.version} of ${serviceName}? This cannot be undone.`,
        'danger'
      ))
    )
      return;
    try {
      if (
        !(await deletePricingVersion(
          user.apiKey,
          currentOrganization.id,
          serviceName,
          pricing.version
        ))
      ) {
        throw new Error('Could not delete this version.');
      }
      onMove(pricing, 'deleted');
    } catch (reason) {
      await showAlert(
        reason instanceof Error ? reason.message : 'Failed to delete version.',
        'danger'
      );
    }
  }
  function endDrag() {
    setDragged(null);
    setTarget(undefined);
  }

  function list(pricings: Pricing[], type: 'active' | 'archived') {
    const active = type === 'active';
    const destination = active ? 'archived' : 'active';
    return (
      <section
        className={`panel min-h-48 transition-colors ${target === type ? 'border-[var(--brand)] bg-[var(--hover)]' : ''}`}
        onDragOver={event => {
          if (dragged && dragged.from !== type) {
            event.preventDefault();
            setTarget(type);
          }
        }}
        onDragLeave={event => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setTarget(undefined);
        }}
        onDrop={event => {
          event.preventDefault();
          if (dragged && dragged.from !== type && canEdit) onMove(dragged.pricing, type);
          endDrag();
        }}
      >
        <div className="panel-heading">
          <h3 className="flex items-center gap-2">
            {active ? <FiCheckCircle className="text-[var(--brand)]" /> : <FiArchive />}
            {active ? 'Active' : 'Archived'}
          </h3>
          <span className="status-tag neutral">{pricings.length}</span>
        </div>
        {!pricings.length && (
          <p className="p-8 text-center text-[var(--sub)]">No {type} versions</p>
        )}
        <ul>
          {pricings.map(pricing => {
            const open = openMenuVersion === pricing.version;
            return (
              <li
                key={pricing.version}
                data-version-focus={focusVersion === pricing.version}
                draggable={canEdit}
                className={`version-item flex flex-wrap items-center gap-3 border-b border-[var(--rule)] py-3 pr-3 pl-5 last:border-0 ${canEdit ? 'cursor-grab' : ''} ${dragged?.pricing === pricing ? 'opacity-50' : ''}`}
                onDragStart={event => {
                  if (!canEdit) return;
                  setOpenMenuVersion(null);
                  setDragged({ pricing, from: type });
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', pricing.version);
                }}
                onDragEnd={endDrag}
              >
                <span className="flex-1 break-all font-mono text-[13px] font-semibold">
                  v{pricing.version}
                </span>
                <span className="text-[13px] text-[var(--sub)]">{pricing.currency}</span>
                <span className="text-[13px] text-[var(--sub)]">
                  {new Date(pricing.createdAt).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    timeZone: 'UTC',
                  })}
                </span>
                <div
                  className="relative"
                  onBlur={e => {
                    if (!e.currentTarget.contains(e.relatedTarget)) setOpenMenuVersion(null);
                  }}
                  onKeyDown={e => {
                    if (open && e.key === 'Escape') {
                      setOpenMenuVersion(null);
                      e.currentTarget.querySelector('button')?.focus();
                    }
                  }}
                >
                  <button
                    className="icon-button cursor-pointer"
                    aria-label={`Pricing ${pricing.version} options`}
                    aria-expanded={open}
                    disabled={menuActionLoadingVersion === pricing.version}
                    onClick={() => setOpenMenuVersion(open ? null : pricing.version)}
                  >
                    <FiMoreVertical />
                  </button>

                  {open && (
                    <motion.div
                      initial={{ opacity: 0, y: -5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.13 }}
                      className="panel version-actions absolute right-0 z-30 w-52 p-1 shadow-xl"
                      onClick={() => setOpenMenuVersion(null)}
                    >
                      <button
                        className="cursor-pointer"
                        onClick={() =>
                          navigate(
                            '/organizations/' +
                              currentOrganization?.id +
                              '/contracts/dashboard?' +
                              new URLSearchParams({
                                service: serviceName,
                                version: pricing.version,
                              })
                          )
                        }
                      >
                        <FiExternalLink />
                        View contracts
                      </button>
                      <button className="cursor-pointer" onClick={() => handleViewYaml(pricing)}>
                        <FiExternalLink />
                        View YAML
                      </button>
                      <button
                        className="cursor-pointer"
                        onClick={() => handleDownloadYaml(pricing)}
                      >
                        <FiDownload />
                        Download YAML
                      </button>
                      {sphereLink(pricing) && (
                        <button
                          className="cursor-pointer"
                          onClick={() => handleOpenInSphere(pricing)}
                        >
                          <FiExternalLink />
                          View in SPHERE
                        </button>
                      )}
                      {canEdit && (
                        <button
                          className="cursor-pointer"
                          onClick={() => onMove(pricing, destination)}
                        >
                          {active ? (
                            <>
                              <FiArchive />
                              Archive
                            </>
                          ) : (
                            <>
                              <FiCheckCircle />
                              Activate
                            </>
                          )}
                        </button>
                      )}
                      {canDelete && (
                        <button
                          className="cursor-pointer text-[var(--red)]"
                          onClick={() => remove(pricing)}
                        >
                          <FiTrash2 />
                          Delete version
                        </button>
                      )}
                    </motion.div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {list(activePricings, 'active')}
      {list(archivedPricings, 'archived')}
      {dragged && canDelete && (
        <div
          className={`fixed inset-x-0 bottom-0 z-40 flex h-20 items-center justify-center gap-2 bg-red-800 text-white ${target === 'trash' ? 'opacity-100' : 'opacity-90'}`}
          onDragOver={e => {
            e.preventDefault();
            setTarget('trash');
          }}
          onDragLeave={() => setTarget(undefined)}
          onDrop={e => {
            e.preventDefault();
            void remove(dragged.pricing);
            endDrag();
          }}
        >
          <FiTrash2 />
          Drop here to delete version
        </div>
      )}
      {confirmElement}
      {alertElement}
    </div>
  );
}
