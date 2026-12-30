import { useEffect } from 'react';

// React Router's BrowserRouter does not expose the data-router blocker API.
export function useDraftGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const before = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const link = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (
        !anchor ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        anchor.hasAttribute('download') ||
        anchor.getAttribute('target') === '_blank'
      )
        return;
      if (!confirm('Discard your unsaved changes?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', before);
    document.addEventListener('click', link, true);
    return () => {
      window.removeEventListener('beforeunload', before);
      document.removeEventListener('click', link, true);
    };
  }, [dirty]);
}
