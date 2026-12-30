import React from 'react';

// Identicons keep the same shape in search, the directory and the active workspace.
const marks: React.JSX.Element[] = [
  <path d="M2 27 15 3h6L8 27zm11 0 11-19 6 19h-6l-2-8-4 8z" />,
  <g>
    <path d="M16 1 30 9v14l-14 8L2 23V9z" />
    <path d="M3 9l13 8 13-8M16 17v14" fill="none" stroke="white" strokeWidth="2.7" />
  </g>,
  <g>
    <circle cx="16" cy="16" r="13" />
    <circle cx="21" cy="12" r="7" fill="white" />
  </g>,
  <path
    d="M4 7v19m8-14v18m8-28v18m8-12v18"
    stroke="currentColor"
    strokeWidth="4"
    strokeLinecap="round"
  />,
  <path d="M3 27V13L16 3v14L29 7v14L16 30V16Z" />,
  <path stroke="currentColor" strokeWidth="3.5" d="M16 1v30M1 16h30M5 5l22 22M5 27 27 5" />,
  <path d="M3 3h26v7H10v12h12v-4h-8v-5h15v16H3Z" />,
  <path
    d="M15 2C1 14 0 27 15 30c15-3 14-16 0-28M4 20h22"
    stroke="currentColor"
    strokeWidth="3.8"
    fill="none"
  />,
  <path d="M2 5h28L19 27H6l7-13h-7z" />,
  <g>
    <circle cx="9" cy="9" r="6" />
    <circle cx="23" cy="9" r="6" />
    <circle cx="9" cy="23" r="6" />
    <circle cx="23" cy="23" r="6" />
  </g>,
  <path d="M3 22C3 0 29 0 29 22H3" />,
  <path d="M8 4v24m8-24v24m8-24v24" stroke="currentColor" strokeWidth="5" />,
];
const palette = ['#183954', '#30685d', '#335683', '#966141', '#465073', '#217876'];

export default function OrganizationMark({
  name,
  icon,
  logo,
  className = 'size-8',
}: {
  name: string;
  logo?: string | null;
  icon?: number | null;
  className?: string;
}) {
  let hash = 0;
  for (const char of name.trim().toLowerCase().normalize())
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  if (icon != null && Number.isInteger(icon) && icon >= 0 && icon < marks.length * palette.length)
    hash = icon;
  return (
    <span
      aria-hidden="true"
      className={`organization-mark inline-grid shrink-0 place-items-center rounded-lg border border-[#e0e7eb] bg-white ${className}`}
    >
      {logo?.startsWith('data:image/png;base64,') ? (
        <img className="size-full rounded-[inherit] object-contain" src={logo} alt="" />
      ) : (
        <svg
          viewBox="0 0 32 32"
          width="74%"
          height="74%"
          fill="currentColor"
          color={palette[Math.floor(hash / marks.length) % palette.length]}
        >
          {marks[hash % marks.length]}
        </svg>
      )}
    </span>
  );
}
