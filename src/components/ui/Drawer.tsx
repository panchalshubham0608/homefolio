import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { acquireBodyScrollLock } from '../../utils/bodyScrollLock';
import { Button } from './Button';
import './Drawer.css';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'default' | 'wide';
  headerTone?: 'default' | 'hero';
  headerExtra?: ReactNode;
  bodyFlush?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  size = 'default',
  headerTone = 'default',
  headerExtra,
  bodyFlush = false,
  footer,
  children,
}: DrawerProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    const releaseScrollLock = acquireBodyScrollLock();
    window.addEventListener('keydown', onKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        className={`drawer-panel ${size === 'wide' ? 'drawer-panel-wide' : ''} ${
          headerTone === 'hero' ? 'drawer-hero-chrome' : ''
        }`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="drawer-handle" aria-hidden="true" />
        <div className="drawer-header">
          <div style={{ minWidth: 0 }}>
            <h2 className="drawer-title">{title}</h2>
            {subtitle ? <p className="drawer-subtitle">{subtitle}</p> : null}
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close panel"
          >
            <X size={18} />
          </Button>
        </div>
        {headerExtra ? <div className="drawer-header-extra">{headerExtra}</div> : null}
        <div className={`drawer-body ${bodyFlush ? 'drawer-body-flush' : ''}`.trim()}>
          {children}
        </div>
        {footer ? <div className="drawer-footer">{footer}</div> : null}
      </div>
    </>
  );
}
