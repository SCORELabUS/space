import React, { useEffect, useId, useRef } from 'react';
import { FiX } from 'react-icons/fi';

export default function DirectoryDialog({
  title,
  children,
  busy = false,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  busy?: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();

  useEffect(() => {
    const dialog = ref.current!;
    // Let the dialog receive initial focus instead of highlighting the close button.
    dialog.showModal();
    dialog.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={label}
      className="org-dialog panel fixed m-auto w-[min(94vw,30rem)] max-h-[85dvh] overflow-auto shadow-2xl backdrop:bg-black/45 dark:backdrop:bg-black/60"
      onCancel={event => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-(--edge) bg-(--sheet) px-5 py-2">
        <h2 id={label} className="[overflow-wrap:anywhere] text-lg font-semibold">
          {title}
        </h2>
        <button
          type="button"
          aria-label="Close"
          disabled={busy}
          onClick={onClose}
          className="icon-button cursor-pointer"
        >
          <FiX />
        </button>
      </div>
      <div className="grid gap-4 p-5 text-sm">{children}</div>
    </dialog>
  );
}
