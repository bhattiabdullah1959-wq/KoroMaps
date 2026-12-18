import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DIALOG = '[role="alertdialog"], [role="dialog"]';

/** The dialogs currently in the page, bottom to top in paint order. */
function openDialogs(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(DIALOG)];
}

/**
 * Keyboard rules for a modal popup (`role="alertdialog"`): focus starts on the
 * first action, Tab and Shift+Tab move only inside the dialog, and Escape closes
 * it. The listeners are attached once, so a parent re-render cannot pull focus
 * back to the first button while the person tabs around the dialog.
 *
 * A second popup can open over the first (a group result over an open fuel popup).
 * Only the top popup handles Escape and Tab, so one Escape closes one popup, and
 * closing it puts focus back on the popup that stays open.
 */
export function useDialogKeys(
  dialogRef: RefObject<HTMLElement | null>,
  firstRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    firstRef.current?.focus();
    const isTop = () => {
      const dialogs = openDialogs();
      return dialogs.length > 0 && dialogs[dialogs.length - 1] === dialogRef.current;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey
        ? (at <= 0 ? items.length - 1 : at - 1)
        : (at < 0 || at === items.length - 1 ? 0 : at + 1);
      items[next]?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      // This popup is gone; if another dialog is still open underneath, keep
      // keyboard focus inside it instead of letting it fall to the page body.
      if (!document.activeElement || document.activeElement === document.body) {
        const dialogs = openDialogs();
        const top = dialogs[dialogs.length - 1];
        const next = top?.querySelector<HTMLElement>(FOCUSABLE);
        next?.focus();
      }
    };
  }, [dialogRef, firstRef]);
}
