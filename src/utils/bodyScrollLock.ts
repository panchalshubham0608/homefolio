let activeLockCount = 0;
let savedBodyOverflow: string | null = null;

/**
 * Reference-counted scroll lock for `document.body`.
 *
 * Safe for nested overlays (e.g. ConfirmDialog opened inside Modal or Drawer):
 * captures the original `overflow` only on the 0 -> 1 transition and restores
 * it only on the final 1 -> 0 transition, regardless of React unmount order.
 */
export function acquireBodyScrollLock(): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  let released = false;
  if (activeLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeLockCount += 1;

  return () => {
    if (released) return;
    released = true;
    activeLockCount = Math.max(0, activeLockCount - 1);
    if (activeLockCount === 0) {
      document.body.style.overflow = savedBodyOverflow ?? '';
      savedBodyOverflow = null;
    }
  };
}
