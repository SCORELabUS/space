import LogoEditor from './LogoEditor';
import { useState } from 'react';
import { FiCheck } from 'react-icons/fi';
import OrganizationMark from './OrganizationMark';

const shapes = [
  'Peak',
  'Cube',
  'Orbit',
  'Signal',
  'Fold',
  'Star',
  'Spiral',
  'Globe',
  'Wing',
  'Grid',
  'Horizon',
  'Columns',
];
const colors = ['Navy', 'Pine', 'Blue', 'Clay', 'Slate', 'Teal'];
export default function OrganizationIconPicker({
  icon,
  logo,
  saveLogo,
  name,
  busy,
  save,
}: {
  icon?: number | null;
  logo?: string | null;
  saveLogo: (pixels: string | null) => Promise<boolean>;
  name: string;
  busy: boolean;
  save: (icon: number | null) => void;
}) {
  const [draft, setDraft] = useState(icon ?? null);
  const [choosing, setChoosing] = useState(false);
  const showLogo = !!logo && !choosing;
  const shape = (draft ?? 0) % shapes.length;
  const tone = Math.floor((draft ?? 0) / shapes.length);
  return (
    <fieldset disabled={busy} className="mt-5 min-w-0 border-t border-(--edge) pt-3">
      <legend className="pr-2 font-semibold">Organization icon</legend>
      <div className="mb-3 flex items-center gap-3">
        <OrganizationMark
          className="size-12"
          logo={showLogo ? logo : null}
          icon={draft}
          name={name}
        />
        <span className="text-sm text-(--sub)">
          {showLogo
            ? 'Custom logo'
            : draft === null
              ? 'Automatic · based on the organization name'
              : shapes[shape] + ' · ' + colors[tone]}
        </span>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <LogoEditor
          name={name}
          hasLogo={!!logo}
          busy={busy}
          save={async pixels => {
            const ok = await saveLogo(pixels);
            if (ok) {
              setDraft(icon ?? null);
              setChoosing(false);
            }
            return ok;
          }}
        />
        {logo && (
          <button
            className="text-link cursor-pointer"
            type="button"
            onClick={async () => {
              if (await saveLogo(null)) {
                setDraft(icon ?? null);
                setChoosing(false);
              }
            }}
          >
            Remove logo
          </button>
        )}
      </div>
      <p className="mb-5 text-xs text-(--sub)">PNG, JPEG or WebP · Up to 5 MB</p>
      <h3 className="mb-2 text-sm">Preset icons</h3>
      <div className="flex flex-wrap gap-2">
        {shapes.map((label, i) => (
          <button
            key={label}
            type="button"
            title={label}
            className="icon-choice cursor-pointer"
            aria-label={label}
            aria-pressed={!showLogo && draft !== null && i === shape}
            onClick={() => {
              setChoosing(true);
              setDraft(i + tone * shapes.length);
            }}
          >
            <OrganizationMark name={name} icon={i + tone * shapes.length} />
          </button>
        ))}
      </div>
      <div className="my-3 flex flex-wrap gap-2" aria-label="Icon color" role="group">
        {colors.map((label, i) => (
          <button
            key={label}
            type="button"
            title={label}
            className="icon-choice cursor-pointer"
            aria-label={label}
            aria-pressed={!showLogo && draft !== null && i === tone}
            onClick={() => {
              setChoosing(true);
              setDraft(shape + i * shapes.length);
            }}
          >
            <OrganizationMark name={name} icon={shape + i * shapes.length} />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-secondary cursor-pointer"
          onClick={() => {
            setChoosing(true);
            setDraft(null);
          }}
          disabled={!showLogo && draft === null}
        >
          Automatic
        </button>
        <button
          type="button"
          className="btn btn-primary cursor-pointer"
          disabled={showLogo || (!logo && draft === (icon ?? null))}
          onClick={() => save(draft)}
        >
          <FiCheck />
          {logo && choosing ? 'Replace logo with icon' : 'Save icon'}
        </button>
      </div>
    </fieldset>
  );
}
