import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  CheckSquare,
  Home,
  Landmark,
  LifeBuoy,
  LogOut,
  Plus,
  Search,
  Settings,
  Shield,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { MEMBER_ROLE_LABELS } from '../../data/labels';
import type { AppRoute } from '../../types/finance';
import { daysUntil, getInitials, isExpiringWithinMonths } from '../../utils/format';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import './AppShell.css';

export type QuickAddAction =
  | 'loan'
  | 'policy'
  | 'stock'
  | 'investment'
  | 'document'
  | 'reminder';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenSearch: () => void;
  onOpenShare: () => void;
  onQuickAdd: (action: QuickAddAction) => void;
  children: ReactNode;
}

const ROUTE_TITLES: Record<AppRoute['page'], { title: string; subtitle: string }> = {
  overview: { title: 'Home', subtitle: 'Household snapshot across loans, investments & insurance' },
  loans: { title: 'Loans', subtitle: 'Liabilities, EMI tracking & balance history' },
  insurance: { title: 'Insurance', subtitle: 'Personal, loan-linked & employer cover' },
  investments: { title: 'Investments', subtitle: 'Live stocks & household wealth portfolio' },
  tasks: { title: 'Tasks', subtitle: 'Nominee updates, KYC checks, renewals & household to-dos' },
  documents: { title: 'Documents', subtitle: 'Private Google Drive household vault' },
  emergency: { title: 'Emergency Guide', subtitle: 'Authenticated read-only family reference' },
  settings: { title: 'Settings', subtitle: 'Household sharing, contacts, export & security' },
};

const AVATAR_COLORS = ['#0F5C4D', '#1D5B79', '#6B4E71', '#7A5C2E'];

export function AppShell({
  route,
  onNavigate,
  onOpenSearch,
  onOpenShare,
  onQuickAdd,
  children,
}: AppShellProps) {
  const { workspace, currentMember, canWrite, switchActiveMember, signOut } = useHousehold();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [signOutConfirm, setSignOutConfirm] = useState(false);
  const quickAddRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenSearch]);

  useEffect(() => {
    if (!quickAddOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (quickAddRef.current && !quickAddRef.current.contains(e.target as Node)) {
        setQuickAddOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [quickAddOpen]);

  const counts = useMemo(() => {
    const activeLoans = workspace.loans.filter((l) => l.status === 'active').length;
    const expiringPolicies = workspace.policies.filter(
      (p) =>
        p.status === 'active' &&
        isExpiringWithinMonths(p.expiryDate, workspace.household.settings.expiryWarningMonths)
    ).length;
    const openTasks = workspace.reminders.filter((r) => r.status === 'open');
    const openReminders = openTasks.length;
    const overdueTasks = openTasks.filter(
      (r) => Boolean(r.dueDate) && daysUntil(r.dueDate) < 0
    ).length;
    const pendingInvites = workspace.invites.filter((i) => i.status === 'pending').length;
    return { activeLoans, expiringPolicies, openReminders, overdueTasks, pendingInvites };
  }, [workspace]);

  const ownerMember = workspace.members.find((m) => m.role === 'owner');
  const isSimulatingOtherRole = ownerMember && currentMember.uid !== ownerMember.uid;
  const pageInfo = ROUTE_TITLES[route.page];

  const handleQuickAddClick = (action: QuickAddAction) => {
    setQuickAddOpen(false);
    onQuickAdd(action);
  };

  const primaryTabs: Array<{
    page: AppRoute['page'];
    label: string;
    shortLabel: string;
    icon: typeof Home;
    badge?: number;
    warn?: boolean;
  }> = [
    {
      page: 'overview',
      label: 'Home',
      shortLabel: 'Home',
      icon: Home,
    },
    {
      page: 'loans',
      label: 'Loans',
      shortLabel: 'Loans',
      icon: Landmark,
      badge: counts.activeLoans || undefined,
    },
    {
      page: 'investments',
      label: 'Investments',
      shortLabel: 'Invest',
      icon: TrendingUp,
    },
    {
      page: 'insurance',
      label: 'Insurance',
      shortLabel: 'Insurance',
      icon: Shield,
      badge: counts.expiringPolicies || undefined,
      warn: counts.expiringPolicies > 0,
    },
    {
      page: 'tasks',
      label: 'Tasks',
      shortLabel: 'Tasks',
      icon: CheckSquare,
      badge: counts.openReminders || undefined,
      warn: counts.overdueTasks > 0,
    },
  ];

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Primary navigation">
        <button
          type="button"
          className="sidebar-brand"
          onClick={() => onNavigate({ page: 'overview' })}
        >
          <span className="brand-mark" aria-hidden="true">
            <img src={`${import.meta.env.BASE_URL}icons/icon.svg`} alt="" />
          </span>
          <span>
            <span className="brand-title">Homefolio</span>
            <span className="brand-subtitle">Family Finance</span>
          </span>
        </button>

        <button
          type="button"
          className="household-card-btn"
          onClick={onOpenShare}
          title="Manage household members and sharing"
        >
          <span style={{ minWidth: 0 }}>
            <span className="household-card-name truncate">
              {workspace.household.name}
            </span>
            <span className="household-card-meta">
              <Users size={11} />
              {workspace.members.length}{' '}
              {workspace.members.length === 1 ? 'member' : 'members'}
              {counts.pendingInvites > 0 ? ` · ${counts.pendingInvites} invited` : ''}
            </span>
          </span>
          <UserPlus size={15} className="text-muted" aria-hidden="true" />
        </button>

        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Workspace</div>
          {primaryTabs.map((item) => {
            const Icon = item.icon;
            const active = route.page === item.page;
            return (
              <button
                key={item.page}
                type="button"
                className={`nav-item ${active ? 'active' : ''}`.trim()}
                onClick={() => onNavigate({ page: item.page })}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={18} aria-hidden="true" />
                <span className="nav-item-label">{item.label}</span>
                {item.badge !== undefined ? (
                  <span
                    className={`nav-pill ${
                      item.warn
                        ? 'nav-pill-warn'
                        : item.page === 'tasks'
                          ? 'nav-pill-brand'
                          : ''
                    }`.trim()}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}

          <div className="sidebar-section-label">Family & Safety</div>
          <button
            type="button"
            className={`nav-item emergency-link ${route.page === 'emergency' ? 'active' : ''}`.trim()}
            onClick={() => onNavigate({ page: 'emergency' })}
            aria-current={route.page === 'emergency' ? 'page' : undefined}
          >
            <LifeBuoy size={18} aria-hidden="true" />
            <span className="nav-item-label">Emergency Guide</span>
          </button>

          <button
            type="button"
            className="nav-item"
            onClick={onOpenShare}
          >
            <Users size={18} aria-hidden="true" />
            <span className="nav-item-label">Share with Family</span>
            {counts.pendingInvites > 0 ? (
              <span className="nav-pill nav-pill-warn">{counts.pendingInvites}</span>
            ) : null}
          </button>

          <button
            type="button"
            className={`nav-item ${route.page === 'settings' ? 'active' : ''}`.trim()}
            onClick={() => onNavigate({ page: 'settings' })}
            aria-current={route.page === 'settings' ? 'page' : undefined}
          >
            <Settings size={18} aria-hidden="true" />
            <span className="nav-item-label">Settings</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="sync-status-chip" title="Firestore & Google Drive will connect in the next phase">
            <span className={`sync-dot ${workspace.household.drive.connected ? '' : 'amber'}`} />
            <span className="truncate">
              {workspace.household.isSampleData
                ? 'Sample Data · Local'
                : 'Local Session'}
            </span>
          </div>

          <div className="user-chip">
            <span className="avatar-circle" aria-hidden="true">
              {getInitials(currentMember.displayName)}
            </span>
            <div className="user-chip-info">
              <span className="user-chip-name truncate">{currentMember.displayName}</span>
              <span className="user-chip-role">{MEMBER_ROLE_LABELS[currentMember.role]}</span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSignOutConfirm(true)}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={16} />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="app-main">
        {isSimulatingOtherRole ? (
          <div className="role-preview-bar no-print" role="status">
            <span>
              Viewing workspace as <strong>{currentMember.displayName}</strong> (
              {MEMBER_ROLE_LABELS[currentMember.role]}
              {currentMember.role === 'viewer' ? ' — read-only' : ' — read/write, no admin'}
              )
            </span>
            <button
              type="button"
              onClick={() => switchActiveMember(ownerMember.uid)}
            >
              Return to {ownerMember.displayName} (Owner)
            </button>
          </div>
        ) : null}

        {/* Desktop Top Bar */}
        <header className="topbar">
          <div style={{ minWidth: 0 }}>
            <div className="topbar-title">{pageInfo.title}</div>
            <div className="topbar-subtitle">{pageInfo.subtitle}</div>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="search-trigger"
              onClick={onOpenSearch}
              aria-label="Search household records"
            >
              <Search size={15} aria-hidden="true" />
              <span>Search records...</span>
              <span className="search-kbd">⌘K</span>
            </button>

            <button
              type="button"
              className="avatar-stack-btn"
              onClick={onOpenShare}
              aria-label="Share household profile with family"
            >
              <span className="avatar-stack" aria-hidden="true">
                {workspace.members.slice(0, 3).map((m, idx) => (
                  <span
                    key={m.uid}
                    className="avatar-circle"
                    style={{ backgroundColor: AVATAR_COLORS[idx % AVATAR_COLORS.length] }}
                  >
                    {getInitials(m.displayName)}
                  </span>
                ))}
              </span>
              <span>Share</span>
            </button>

            {canWrite ? (
              <div className="quick-add-anchor" ref={quickAddRef}>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setQuickAddOpen((prev) => !prev)}
                  aria-expanded={quickAddOpen}
                  aria-haspopup="menu"
                >
                  <Plus size={15} />
                  Add
                </Button>
                {quickAddOpen ? (
                  <div className="quick-add-menu" role="menu">
                    <button
                      type="button"
                      className="quick-add-item"
                      role="menuitem"
                      onClick={() => handleQuickAddClick('loan')}
                    >
                      <Landmark size={16} /> New Loan
                    </button>
                    <button
                      type="button"
                      className="quick-add-item"
                      role="menuitem"
                      onClick={() => handleQuickAddClick('policy')}
                    >
                      <Shield size={16} /> New Insurance Policy
                    </button>
                    <button
                      type="button"
                      className="quick-add-item"
                      role="menuitem"
                      onClick={() => handleQuickAddClick('stock')}
                    >
                      <Activity size={16} /> New Stock / ETF (Live)
                    </button>
                    <button
                      type="button"
                      className="quick-add-item"
                      role="menuitem"
                      onClick={() => handleQuickAddClick('investment')}
                    >
                      <TrendingUp size={16} /> New Investment (MF / EPF / FD)
                    </button>
                    <button
                      type="button"
                      className="quick-add-item"
                      role="menuitem"
                      onClick={() => handleQuickAddClick('reminder')}
                    >
                      <CheckSquare size={16} /> New Task
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </header>

        {/* Mobile Native-Style App Header */}
        <header className="mobile-header">
          <div className="mobile-header-left">
            <span className="brand-mark" style={{ width: 30, height: 30, borderRadius: 8 }}>
              <img
                src={`${import.meta.env.BASE_URL}icons/icon.svg`}
                alt=""
                style={{ width: 30, height: 30, borderRadius: 8 }}
              />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="mobile-header-title truncate">{pageInfo.title}</div>
              <span className="mobile-header-sub truncate">{workspace.household.name}</span>
            </div>
          </div>

          <div className="mobile-header-actions">
            <button
              type="button"
              className="mobile-icon-btn"
              onClick={onOpenSearch}
              aria-label="Search records"
            >
              <Search size={19} />
            </button>
            <button
              type="button"
              className="mobile-icon-btn"
              onClick={onOpenShare}
              aria-label="Share with family"
            >
              <UserPlus size={19} />
            </button>
            <button
              type="button"
              className={`mobile-icon-btn ${route.page === 'emergency' ? 'emergency' : ''}`.trim()}
              onClick={() => onNavigate({ page: 'emergency' })}
              aria-label="Emergency Guide"
            >
              <LifeBuoy size={19} />
            </button>
            <button
              type="button"
              className={`mobile-icon-btn ${route.page === 'settings' ? 'active' : ''}`.trim()}
              onClick={() => onNavigate({ page: 'settings' })}
              aria-label="Settings"
            >
              <Settings size={19} />
            </button>
          </div>
        </header>

        <main className="page-container">{children}</main>
      </div>

      {/* Mobile Bottom Tab Bar — 5 Primary Modules */}
      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {primaryTabs.map((item) => {
          const Icon = item.icon;
          const active = route.page === item.page;
          return (
            <button
              key={item.page}
              type="button"
              className={`mobile-tab ${active ? 'active' : ''}`.trim()}
              onClick={() => onNavigate({ page: item.page })}
              aria-current={active ? 'page' : undefined}
            >
              <span className="mobile-tab-icon">
                <Icon size={20} strokeWidth={active ? 2.2 : 1.85} />
                {item.page === 'tasks' && item.badge !== undefined ? (
                  <span
                    className={`mobile-tab-badge tabular-nums ${
                      item.warn ? 'is-warn' : ''
                    }`.trim()}
                    aria-label={`${item.badge} active ${
                      item.badge === 1 ? 'task' : 'tasks'
                    }`}
                  >
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                ) : item.warn ? (
                  <span className="mobile-tab-dot" aria-hidden="true" />
                ) : null}
              </span>
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <ConfirmDialog
        open={signOutConfirm}
        onClose={() => setSignOutConfirm(false)}
        onConfirm={signOut}
        title="Sign out of Homefolio?"
        description="Signing out clears all in-memory session state and returns you to the sign-in screen."
        confirmLabel="Sign out"
        tone="primary"
      />
    </div>
  );
}
