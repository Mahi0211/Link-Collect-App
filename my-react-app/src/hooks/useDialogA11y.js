import { useEffect } from 'react';

/**
 * Attaches Escape-key dismissal while a dialog or modal is open.
 */
export function useDialogA11y(isOpen, onClose) {
  useEffect(() => {
    if (!isOpen || !onClose) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);
}
