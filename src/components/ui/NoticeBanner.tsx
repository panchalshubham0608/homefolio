import type { ReactNode } from 'react';
import { AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import './NoticeBanner.css';

interface NoticeBannerProps {
  tone?: 'info' | 'warn' | 'emergency' | 'subtle';
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}

export function NoticeBanner({
  tone = 'subtle',
  title,
  children,
  action,
  icon,
}: NoticeBannerProps) {
  const defaultIcon =
    tone === 'emergency' ? (
      <ShieldAlert size={18} />
    ) : tone === 'warn' ? (
      <AlertTriangle size={17} />
    ) : (
      <Info size={16} />
    );

  return (
    <div className={`notice notice-${tone}`} role={tone === 'emergency' ? 'region' : 'note'}>
      <span className="notice-icon" aria-hidden="true">
        {icon ?? defaultIcon}
      </span>
      <div className="notice-body">
        {title ? <div className="notice-title">{title}</div> : null}
        <div>{children}</div>
      </div>
      {action ? <div className="notice-action">{action}</div> : null}
    </div>
  );
}
