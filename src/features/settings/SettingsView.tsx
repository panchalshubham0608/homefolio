import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Fingerprint,
  FolderLock,
  KeyRound,
  Lock,
  LogOut,
  Phone,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { useMarketQuotes } from '../../context/MarketQuotesContext';
import { MEMBER_ROLE_LABELS } from '../../data/labels';
import { isValidMarketProxyUrl } from '../../utils/validation';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { validateVaultPassphrase } from '../../services/vaultCrypto';
import { suggestPasskeyDeviceLabel } from '../../services/vaultPasskey';
import type {
  AppRoute,
  EmergencyContact,
  HouseholdInvite,
  HouseholdMember,
} from '../../types/finance';
import { exportHouseholdJson, exportSummaryCsv } from '../../utils/export';
import { formatDate, getInitials } from '../../utils/format';
import { maskEmail } from '../../utils/mask';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { SelectField, TextField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { NewPassphraseFields } from '../../components/vault/NewPassphraseFields';
import { DriveConnectCard } from '../documents/DriveConnectCard';
import { ContactFormModal } from './ContactFormModal';
import './SettingsView.css';

type SettingsTab = 'sharing' | 'contacts' | 'integrations' | 'export' | 'account';

interface SettingsViewProps {
  activeTab?: SettingsTab;
  onNavigate: (route: AppRoute) => void;
  onOpenShare: () => void;
}

export function SettingsView({
  activeTab,
  onNavigate,
  onOpenShare,
}: SettingsViewProps) {
  const {
    authUser,
    authBusy,
    authError,
    clearAuthError,
    acceptInviteCode,
    userHouseholds,
    switchHousehold,
    isLiveFirestore,
    vaultBusy,
    vaultError,
    clearVaultError,
    unencryptedRecordCount,
    passkeySupported,
    householdPasskeys,
    passkeyEnrollment,
    lockVault,
    changeVaultPassphrase,
    preparePasskeyEnrollment,
    runPasskeyEnrollmentStep,
    cancelPasskeyEnrollment,
    removeHouseholdPasskey,
    encryptLegacyRecords,
    workspace,
    currentMember,
    canWrite,
    canManageHousehold,
    updateHouseholdMeta,
    updateSettings,
    revokeInvite,
    toggleMemberDriveAccess,
    removeMember,
    deleteContact,
    clearAllHouseholdRecords,
    signOut,
  } = useHousehold();

  const pwa = usePwaInstall();
  const { proxyMode, testProxyUrl, refreshQuotes } = useMarketQuotes();

  const [hhName, setHhName] = useState(workspace.household.name);
  const [savedProfile, setSavedProfile] = useState(false);

  const [marketProxyInput, setMarketProxyInput] = useState(
    workspace.household.settings.marketDataProxyUrl ?? ''
  );
  const [marketProxyStatus, setMarketProxyStatus] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [marketProxyTesting, setMarketProxyTesting] = useState(false);

  useEffect(() => {
    setHhName(workspace.household.name);
  }, [workspace.household.id, workspace.household.name]);

  useEffect(() => {
    setMarketProxyInput(workspace.household.settings.marketDataProxyUrl ?? '');
  }, [workspace.household.id, workspace.household.settings.marketDataProxyUrl]);

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<EmergencyContact | undefined>();
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState('');

  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [joinLocalError, setJoinLocalError] = useState('');

  const [rotatePassModalOpen, setRotatePassModalOpen] = useState(false);
  const [currPassInput, setCurrPassInput] = useState('');
  const [nextPassInput, setNextPassInput] = useState('');
  const [confirmNextPassInput, setConfirmNextPassInput] = useState('');
  const [passLocalError, setPassLocalError] = useState('');
  const [vaultBannerMsg, setVaultBannerMsg] = useState('');

  const [addPasskeyModalOpen, setAddPasskeyModalOpen] = useState(false);
  const [passkeyLabelInput, setPasskeyLabelInput] = useState('');
  const [passkeyVerifyPassInput, setPasskeyVerifyPassInput] = useState('');
  const [passkeyLocalError, setPasskeyLocalError] = useState('');

  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<HouseholdMember | null>(null);
  const [inviteToRevoke, setInviteToRevoke] = useState<HouseholdInvite | null>(null);

  const pendingInvites = workspace.invites.filter((i) => i.status === 'pending');

  const handleCopyInvite = async (inv: HouseholdInvite) => {
    const message = `You're invited to join "${workspace.household.name}" on Homefolio. Sign in with Google using your invited email and enter code: ${inv.inviteCode}`;
    try {
      await navigator.clipboard.writeText(message);
      setCopiedInviteId(inv.id);
      window.setTimeout(() => {
        setCopiedInviteId((prev) => (prev === inv.id ? null : prev));
      }, 2000);
    } catch {
      setCopiedInviteId(null);
    }
  };

  const setTab = (tab: SettingsTab) => {
    onNavigate({ page: 'settings', tab });
  };

  const openJoinModal = () => {
    setJoinLocalError('');
    clearAuthError();
    setInviteCode('');
    setJoinModalOpen(true);
  };

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    if (!hhName.trim()) return;
    updateHouseholdMeta({ name: hhName });
    setSavedProfile(true);
    window.setTimeout(() => setSavedProfile(false), 2000);
  };

  const handleSaveMarketProxy = (e: FormEvent) => {
    e.preventDefault();
    setMarketProxyStatus(null);
    const check = isValidMarketProxyUrl(marketProxyInput);
    if (!check.valid) {
      setMarketProxyStatus({ tone: 'err', text: check.error });
      return;
    }
    updateSettings({
      marketDataProxyUrl: check.normalized || undefined,
    });
    setMarketProxyInput(check.normalized);
    setMarketProxyStatus({
      tone: 'ok',
      text: check.normalized
        ? 'Market quote proxy saved for your household. Refreshing live quotes…'
        : 'Custom market quote proxy cleared.',
    });
    window.setTimeout(() => {
      void refreshQuotes();
    }, 150);
  };

  const handleTestMarketProxy = async () => {
    setMarketProxyStatus(null);
    const check = isValidMarketProxyUrl(marketProxyInput);
    if (!check.valid || !check.normalized) {
      setMarketProxyStatus({
        tone: 'err',
        text: check.valid
          ? 'Enter your deployed HTTPS worker URL first.'
          : check.error,
      });
      return;
    }
    setMarketProxyTesting(true);
    try {
      const res = await testProxyUrl(check.normalized);
      setMarketProxyStatus({
        tone: res.ok ? 'ok' : 'err',
        text: res.message,
      });
    } finally {
      setMarketProxyTesting(false);
    }
  };

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setJoinLocalError('');
    clearAuthError();
    if (!inviteCode.trim()) {
      setJoinLocalError('Please enter an invite code.');
      return;
    }
    const ok = await acceptInviteCode(inviteCode, currentMember.displayName);
    if (ok) {
      setInviteCode('');
      setJoinModalOpen(false);
      onNavigate({ page: 'overview' });
    }
  };

  const hasSelectedSection = Boolean(activeTab);
  const currentTab: SettingsTab = activeTab ?? 'sharing';
  const householdCount = Math.max(userHouseholds.length, 1);

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    description: string;
    badge?: string;
    icon: typeof Users;
  }> = [
    {
      id: 'sharing',
      label: 'Household & Sharing',
      description: `${householdCount} ${householdCount === 1 ? 'household' : 'households'} · ${workspace.members.length} ${workspace.members.length === 1 ? 'member' : 'members'}`,
      badge: pendingInvites.length > 0 ? `${pendingInvites.length} pending` : undefined,
      icon: Users,
    },
    {
      id: 'contacts',
      label: 'Contacts',
      description:
        workspace.contacts.length === 0
          ? 'Add emergency & advisor contacts'
          : `${workspace.contacts.length} saved ${workspace.contacts.length === 1 ? 'contact' : 'contacts'}`,
      icon: Phone,
    },
    {
      id: 'integrations',
      label: 'Document Storage',
      description: workspace.household.drive.connected
        ? 'Google Drive · Connected'
        : 'Google Drive · Not connected',
      icon: FolderLock,
    },
    {
      id: 'export',
      label: 'Export & Backup',
      description: 'Download JSON or spreadsheet copies',
      icon: Download,
    },
    {
      id: 'account',
      label: 'Account & App',
      description: 'Install app, join household, sign out',
      icon: ShieldCheck,
    },
  ];

  const currentTabMeta = tabs.find((t) => t.id === currentTab) ?? tabs[0];

  return (
    <div
      className={`stack-lg settings-page ${
        hasSelectedSection ? 'settings-mobile-detail' : 'settings-mobile-index'
      }`}
    >
      <div className="page-header settings-overview-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-desc">
            Manage your household profile, family access, emergency contacts, and backups.
          </p>
        </div>
        <div className="page-actions settings-page-actions">
          <Button variant="secondary" size="sm" onClick={openJoinModal}>
            <KeyRound size={14} /> Join household
          </Button>
          <Button variant="soft" size="sm" onClick={onOpenShare}>
            <UserPlus size={14} /> Share with family
          </Button>
        </div>
      </div>

      <div className="settings-mobile-detail-header">
        <button
          type="button"
          className="back-btn"
          onClick={() => onNavigate({ page: 'settings' })}
        >
          <ArrowLeft size={16} /> Settings
        </button>
        <div>
          <h1 className="page-title">{currentTabMeta.label}</h1>
          <p className="page-desc">{currentTabMeta.description}</p>
        </div>
      </div>

      <nav className="card settings-mobile-menu" aria-label="Settings sections">
        <div className="list-divider">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className="settings-menu-item"
                onClick={() => setTab(tab.id)}
              >
                <span className="settings-menu-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="settings-menu-text">
                  <span className="settings-menu-title">{tab.label}</span>
                  <span className="settings-menu-desc">{tab.description}</span>
                </span>
                {tab.badge ? <Badge tone="warn">{tab.badge}</Badge> : null}
                <ChevronRight
                  size={17}
                  className="settings-menu-chevron"
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </nav>

      <div
        className="tabs-bar settings-desktop-tabs"
        role="tablist"
        aria-label="Settings sections"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={currentTab === tab.id}
              className={`tab-btn ${currentTab === tab.id ? 'active' : ''}`.trim()}
              onClick={() => setTab(tab.id)}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="settings-section-body">
      {/* TAB 1: Household & Family Sharing */}
      {currentTab === 'sharing' ? (
        <div className="stack-lg">
          <Card>
            <CardHeader
              title={`Your households (${householdCount})`}
              subtitle="Switch between households you belong to or join another with an invite code"
              action={
                <Button variant="secondary" size="sm" onClick={openJoinModal}>
                  <KeyRound size={14} /> Join with invite code
                </Button>
              }
            />
            <div className="list-divider">
              {(userHouseholds.length > 0
                ? userHouseholds
                : [
                    {
                      id: workspace.household.id,
                      name: workspace.household.name,
                      role: currentMember.role,
                    },
                  ]
              ).map((hh) => {
                const isActive = hh.id === workspace.household.id;
                return (
                  <div key={hh.id} className="settings-row">
                    <div className="flex-row settings-row-main">
                      <span className="avatar-circle lg" aria-hidden="true">
                        {getInitials(hh.name)}
                      </span>
                      <div className="settings-row-body">
                        <div className="flex-row flex-wrap">
                          <strong style={{ fontSize: '0.9rem' }}>{hh.name}</strong>
                          <Badge
                            tone={
                              hh.role === 'owner'
                                ? 'goal'
                                : hh.role === 'member'
                                  ? 'active'
                                  : 'stale'
                            }
                          >
                            {MEMBER_ROLE_LABELS[hh.role]}
                          </Badge>
                          {isActive ? <Badge tone="active">Active</Badge> : null}
                        </div>
                        <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                          {isActive
                            ? 'Currently viewing this household'
                            : 'Shared household you belong to'}
                        </div>
                      </div>
                    </div>
                    {!isActive ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="settings-row-action-single"
                        onClick={() => void switchHousehold(hh.id)}
                      >
                        Switch
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Household profile & preferences"
              subtitle={`Currency: Indian Rupee (₹) · Created ${formatDate(workspace.household.createdAt)}`}
            />
            <form className="card-pad form-stack" onSubmit={handleSaveProfile}>
              <TextField
                id="set-hh-name"
                label="Household name"
                value={hhName}
                onChange={(e) => setHhName(e.target.value)}
                disabled={!canManageHousehold}
              />

              <div className="form-grid-2">
                <SelectField
                  id="set-stale-days"
                  label="Remind to review records after"
                  value={String(workspace.household.settings.staleThresholdDays)}
                  onChange={(e) =>
                    updateSettings({ staleThresholdDays: Number(e.target.value) })
                  }
                  disabled={!canWrite}
                >
                  <option value="30">30 days</option>
                  <option value="60">60 days (recommended)</option>
                  <option value="90">90 days</option>
                  <option value="180">6 months</option>
                </SelectField>

                <SelectField
                  id="set-expiry-months"
                  label="Insurance expiry warning window"
                  value={String(workspace.household.settings.expiryWarningMonths)}
                  onChange={(e) =>
                    updateSettings({ expiryWarningMonths: Number(e.target.value) })
                  }
                  disabled={!canWrite}
                >
                  <option value="6">Next 6 months</option>
                  <option value="12">Next 12 months (recommended)</option>
                  <option value="18">Next 18 months</option>
                </SelectField>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={workspace.household.settings.compactIndianNumbers}
                  onChange={(e) =>
                    updateSettings({ compactIndianNumbers: e.target.checked })
                  }
                  disabled={!canWrite}
                />
                <span>
                  Use compact lakh / crore formatting in summary cards (e.g.{' '}
                  <strong>₹42.6 L</strong> instead of <strong>₹42,60,000</strong>)
                </span>
              </label>

              {canManageHousehold ? (
                <div className="flex-row settings-form-submit">
                  <Button type="submit" variant="primary" size="sm">
                    {savedProfile ? (
                      <>
                        <Check size={14} /> Saved
                      </>
                    ) : (
                      'Save changes'
                    )}
                  </Button>
                </div>
              ) : null}
            </form>
          </Card>

          <Card>
            <CardHeader
              title={`Family members (${workspace.members.length})`}
              subtitle="Invite your spouse or trusted relatives and manage access"
              action={
                <Button variant="primary" size="sm" onClick={onOpenShare}>
                  <UserPlus size={14} /> Invite member
                </Button>
              }
            />
            <div className="list-divider">
              {workspace.members.map((m) => (
                <div key={m.uid} className="settings-row">
                  <div className="flex-row settings-row-main">
                    <span className="avatar-circle lg">{getInitials(m.displayName)}</span>
                    <div className="settings-row-body">
                      <div className="flex-row flex-wrap">
                        <strong style={{ fontSize: '0.9rem' }}>{m.displayName}</strong>
                        <Badge
                          tone={
                            m.role === 'owner'
                              ? 'goal'
                              : m.role === 'member'
                                ? 'active'
                                : 'stale'
                          }
                        >
                          {MEMBER_ROLE_LABELS[m.role]}
                        </Badge>
                        {m.uid === currentMember.uid ? (
                          <Badge tone="neutral">You</Badge>
                        ) : null}
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        {maskEmail(m.email)} · {m.relationship} ·{' '}
                        {m.driveAccessGranted
                          ? 'Documents shared'
                          : 'No document access'}
                      </div>
                    </div>
                  </div>
                  {canManageHousehold && m.role !== 'owner' ? (
                    <div className="flex-row settings-row-actions settings-row-actions-split">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleMemberDriveAccess(m.uid)}
                      >
                        {m.driveAccessGranted ? 'Hide docs' : 'Share docs'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${m.displayName}`}
                        onClick={() => setMemberToRemove(m)}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </Card>

          {pendingInvites.length > 0 ? (
            <Card>
              <CardHeader
                title={`Pending invites (${pendingInvites.length})`}
                subtitle="Share the invite message so your family member can join after signing in with Google"
              />
              <div className="list-divider">
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="settings-row">
                    <div className="settings-row-main settings-row-body">
                      <div className="flex-row flex-wrap">
                        <strong style={{ fontSize: '0.9rem' }}>{inv.inviteeName}</strong>
                        <Badge tone="warn">Pending</Badge>
                        <span className="settings-code-pill">{inv.inviteCode}</span>
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        {maskEmail(inv.email)} · {inv.relationship} ·{' '}
                        {MEMBER_ROLE_LABELS[inv.role]} · Expires {formatDate(inv.expiresAt)}
                      </div>
                    </div>
                    <div className="flex-row settings-row-actions settings-row-actions-equal">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleCopyInvite(inv)}
                      >
                        {copiedInviteId === inv.id ? (
                          <>
                            <Check size={13} /> Copied
                          </>
                        ) : (
                          <>
                            <Copy size={13} /> Copy
                          </>
                        )}
                      </Button>
                      <div className="settings-row">
                  <div className="settings-row-main settings-row-body">
                    <strong style={{ fontSize: '0.88rem' }}>
                      Passkey quick unlock
                    </strong>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      {passkeySupported
                        ? 'Unlock with Face ID, Touch ID, or device passkey synced across your devices via iCloud Keychain or Google Password Manager.'
                        : 'Passkey unlock requires a modern browser over HTTPS (or localhost).'}
                    </div>
                    {householdPasskeys.length > 0 ? (
                      <div className="settings-passkey-list">
                        {householdPasskeys.map((pk) => (
                          <div key={pk.credentialId} className="settings-passkey-item">
                            <span className="settings-passkey-icon" aria-hidden="true">
                              <Fingerprint size={14} />
                            </span>
                            <div className="settings-passkey-meta">
                              <span className="settings-passkey-label">{pk.label}</span>
                              <span className="settings-passkey-date">
                                Added {formatDate(pk.createdAt)}
                              </span>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove ${pk.label}`}
                              disabled={vaultBusy}
                              onClick={() => {
                                void removeHouseholdPasskey(pk.credentialId).then((ok) => {
                                  if (ok) {
                                    setVaultBannerMsg(`Removed passkey "${pk.label}".`);
                                  }
                                });
                              }}
                            >
                              <Trash2 size={14} className="text-danger" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {passkeySupported ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="settings-row-action-single"
                      disabled={vaultBusy}
                      onClick={() => {
                        setPasskeyLocalError('');
                        clearVaultError();
                        setPasskeyLabelInput(suggestPasskeyDeviceLabel());
                        setPasskeyVerifyPassInput('');
                        setAddPasskeyModalOpen(true);
                      }}
                    >
                      <Fingerprint size={14} /> Add passkey
                    </Button>
                  ) : null}
                </div>

                {canManageHousehold ? (
                        <Button
                          variant="danger-soft"
                          size="sm"
                          onClick={() => setInviteToRevoke(inv)}
                        >
                          Revoke
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}

      {/* TAB 2: Emergency Contacts */}
      {currentTab === 'contacts' ? (
        <Card>
          <CardHeader
            title={`Emergency & provider contacts (${workspace.contacts.length})`}
            subtitle="Shown clearly inside the read-only Emergency Guide"
            action={
              canWrite ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEditingContact(undefined);
                    setContactModalOpen(true);
                  }}
                >
                  <Plus size={14} /> Add contact
                </Button>
              ) : undefined
            }
          />
          {workspace.contacts.length === 0 ? (
            <div className="card-pad text-muted" style={{ fontSize: '0.86rem' }}>
              No contacts added yet. Add your bank manager, employer HR desk, or tax
              advisor so your family always knows who to call.
            </div>
          ) : (
            <div className="list-divider">
              {workspace.contacts.map((c) => (
                <div key={c.id} className="settings-row">
                  <div className="settings-row-main settings-row-body">
                    <div className="flex-row flex-wrap">
                      <strong>{c.name}</strong>
                      {c.priority === 'primary' ? (
                        <Badge tone="danger">Primary</Badge>
                      ) : (
                        <Badge tone="neutral">Secondary</Badge>
                      )}
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.8rem' }}>
                      {c.role} · {c.organisation} · {c.phone}
                      {c.email ? ` · ${maskEmail(c.email)}` : ''}
                    </div>
                    {c.notes ? (
                      <div
                        className="text-secondary"
                        style={{ fontSize: '0.78rem', marginTop: 2 }}
                      >
                        {c.notes}
                      </div>
                    ) : null}
                  </div>
                  {canWrite ? (
                    <div className="flex-row settings-row-icon-actions">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${c.name}`}
                        onClick={() => {
                          setEditingContact(c);
                          setContactModalOpen(true);
                        }}
                      >
                        <Edit3 size={14} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${c.name}`}
                        onClick={() => deleteContact(c.id)}
                      >
                        <Trash2 size={14} className="text-danger" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {/* TAB 3: Document Storage & Live Market Feed */}
      {currentTab === 'integrations' ? (
        <div className="stack-md">
          <DriveConnectCard variant="settings" />

          <Card className="integration-card">
            <div className="flex-between flex-wrap settings-card-split">
              <div className="flex-row settings-row-main">
                <TrendingUp size={19} className="text-positive" style={{ flexShrink: 0 }} />
                <div className="settings-row-body">
                  <h2 className="card-title">Live Stock Prices (NSE, BSE &amp; US)</h2>
                  <p className="card-subtitle">
                    {proxyMode === 'custom'
                      ? 'Connected to your household quote worker'
                      : proxyMode === 'env'
                        ? 'Connected via build-time quote worker'
                        : proxyMode === 'dev_proxy'
                          ? 'Active via local development market proxy (127.0.0.1)'
                          : 'Configure your authenticated quote worker for GitHub Pages'}
                  </p>
                </div>
              </div>
              <Badge
                tone={
                  proxyMode === 'unconfigured'
                    ? 'warn'
                    : 'active'
                }
              >
                {proxyMode === 'custom'
                  ? 'Connected'
                  : proxyMode === 'env'
                    ? 'Active'
                    : proxyMode === 'dev_proxy'
                      ? 'Local proxy'
                      : 'Setup optional'}
              </Badge>
            </div>
            <ul className="integration-list">
              <li>
                Live prices are fetched <strong>only while you are signed in</strong> with
                your vault unlocked — never on signed-out screens.
              </li>
              <li>
                Only ticker symbols (e.g. <code>RELIANCE.NS</code>, <code>GOOGL</code>) are
                sent; your share counts and portfolio value stay encrypted in your browser.
              </li>
              <li>
                For GitHub Pages, deploy the included Cloudflare Worker in{' '}
                <code>workers/market-proxy/</code> and paste its HTTPS URL below.
              </li>
            </ul>

            {canWrite ? (
              <form
                className="stack-sm"
                style={{ marginTop: 12 }}
                onSubmit={handleSaveMarketProxy}
                noValidate
              >
                <TextField
                  id="settings-market-proxy"
                  label="Authenticated Quote Proxy URL (HTTPS)"
                  type="url"
                  placeholder="https://homefolio-market-proxy.your-name.workers.dev"
                  value={marketProxyInput}
                  onChange={(e) => setMarketProxyInput(e.target.value)}
                  help="Optional locally; required on static GitHub Pages if VITE_MARKET_DATA_URL isn't set in GitHub Actions."
                />
                <div className="flex-row flex-wrap" style={{ gap: 8 }}>
                  <Button variant="primary" size="sm" type="submit">
                    Save proxy URL
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    disabled={marketProxyTesting || !marketProxyInput.trim()}
                    onClick={() => void handleTestMarketProxy()}
                  >
                    {marketProxyTesting ? 'Testing…' : 'Test connection'}
                  </Button>
                  {workspace.household.settings.marketDataProxyUrl ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      onClick={() => {
                        setMarketProxyInput('');
                        updateSettings({ marketDataProxyUrl: undefined });
                        setMarketProxyStatus({
                          tone: 'ok',
                          text: 'Cleared custom proxy URL.',
                        });
                      }}
                    >
                      Clear
                    </Button>
                  ) : null}
                </div>
                {marketProxyStatus ? (
                  <div
                    role="status"
                    className={`badge ${
                      marketProxyStatus.tone === 'ok' ? 'badge-active' : 'badge-danger'
                    }`}
                    style={{ alignSelf: 'flex-start', padding: '6px 10px' }}
                  >
                    {marketProxyStatus.text}
                  </div>
                ) : null}
              </form>
            ) : null}
          </Card>

          <Card className="integration-card">
            <div className="flex-between flex-wrap settings-card-split">
              <div className="flex-row settings-row-main">
                <ShieldCheck size={19} className="text-positive" style={{ flexShrink: 0 }} />
                <div className="settings-row-body">
                  <h2 className="card-title">Google Account</h2>
                  <p className="card-subtitle">
                    {authUser ? `Signed in as ${authUser.email}` : 'Not signed in'}
                  </p>
                </div>
              </div>
              <Badge tone="active">Connected</Badge>
            </div>
            <ul className="integration-list">
              <li>Sign in safely with Google — Homefolio never stores a password.</li>
              <li>Your household records stay private and synced automatically.</li>
            </ul>
          </Card>
        </div>
      ) : null}

      {/* TAB 4: Export & Backup */}
      {currentTab === 'export' ? (
        <div className="stack-md">
          <NoticeBanner tone="warn" title="Keep exported files in a safe place">
            Downloaded files contain readable copies of your household records. Store
            them somewhere private and encrypted.
          </NoticeBanner>

          <div className="grid-2">
            <Card padded className="stack-md">
              <div>
                <h2 className="card-title">Full backup (JSON)</h2>
                <p className="card-subtitle">
                  A complete copy of your loans, history, insurance policies,
                  investments, document details, reminders, and contacts.
                </p>
              </div>
              <Button
                variant="primary"
                onClick={() => {
                  exportHouseholdJson(workspace);
                  setExportStatus('Full backup downloaded.');
                }}
              >
                <Download size={15} /> Download backup
              </Button>
            </Card>

            <Card padded className="stack-md">
              <div>
                <h2 className="card-title">Spreadsheet summary (CSV)</h2>
                <p className="card-subtitle">
                  A summary of your loans, insurance policies, and investments ready to
                  open in Excel or Google Sheets.
                </p>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  exportSummaryCsv(workspace);
                  setExportStatus('Spreadsheet summary downloaded.');
                }}
              >
                <Download size={15} /> Download spreadsheet
              </Button>
            </Card>
          </div>

          {exportStatus ? (
            <div
              className="badge badge-active"
              style={{ alignSelf: 'flex-start', padding: '6px 10px' }}
            >
              <Check size={14} /> {exportStatus}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 5: Account & App */}
      {currentTab === 'account' ? (
        <div className="stack-lg">
          {isLiveFirestore && workspace.household.vault ? (
            <Card>
              <CardHeader
                title="End-to-End Vault Encryption"
                subtitle={`AES-256-GCM active since ${formatDate(workspace.household.vault.enabledAt)} · Key stays in memory only`}
                action={<Badge tone="active">Encrypted</Badge>}
              />
              <div className="list-divider">
                {vaultBannerMsg ? (
                  <div style={{ padding: '12px 18px' }}>
                    <NoticeBanner tone="info">{vaultBannerMsg}</NoticeBanner>
                  </div>
                ) : null}

                <div className="settings-row">
                  <div className="settings-row-main settings-row-body">
                    <strong style={{ fontSize: '0.88rem' }}>Lock household vault</strong>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      Immediately wipes the decryption key and decrypted financial records
                      from memory on this device.
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="settings-row-action-single"
                    onClick={lockVault}
                  >
                    <Lock size={14} /> Lock vault
                  </Button>
                </div>

                <div className="settings-row">
                  <div className="settings-row-main settings-row-body">
                    <strong style={{ fontSize: '0.88rem' }}>
                      Passkey quick unlock
                    </strong>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      {passkeySupported
                        ? 'Unlock with Face ID, Touch ID, or device passkey synced across your devices via iCloud Keychain or Google Password Manager.'
                        : 'Passkey unlock requires a modern browser over HTTPS (or localhost).'}
                    </div>
                    {householdPasskeys.length > 0 ? (
                      <div className="settings-passkey-list">
                        {householdPasskeys.map((pk) => (
                          <div key={pk.credentialId} className="settings-passkey-item">
                            <span className="settings-passkey-icon" aria-hidden="true">
                              <Fingerprint size={14} />
                            </span>
                            <div className="settings-passkey-meta">
                              <span className="settings-passkey-label">{pk.label}</span>
                              <span className="settings-passkey-date">
                                Added {formatDate(pk.createdAt)}
                              </span>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove ${pk.label}`}
                              disabled={vaultBusy}
                              onClick={() => {
                                void removeHouseholdPasskey(pk.credentialId).then((ok) => {
                                  if (ok) {
                                    setVaultBannerMsg(`Removed passkey "${pk.label}".`);
                                  }
                                });
                              }}
                            >
                              <Trash2 size={14} className="text-danger" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {passkeySupported ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="settings-row-action-single"
                      disabled={vaultBusy}
                      onClick={() => {
                        setPasskeyLocalError('');
                        clearVaultError();
                        setPasskeyLabelInput(suggestPasskeyDeviceLabel());
                        setPasskeyVerifyPassInput('');
                        setAddPasskeyModalOpen(true);
                      }}
                    >
                      <Fingerprint size={14} /> Add passkey
                    </Button>
                  ) : null}
                </div>

                {canManageHousehold ? (
                  <div className="settings-row">
                    <div className="settings-row-main settings-row-body">
                      <strong style={{ fontSize: '0.88rem' }}>
                        Change Vault Passphrase
                      </strong>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        Re-wraps your household key under a new passphrase without
                        re-encrypting every record.
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="settings-row-action-single"
                      onClick={() => {
                        setPassLocalError('');
                        clearVaultError();
                        setCurrPassInput('');
                        setNextPassInput('');
                        setConfirmNextPassInput('');
                        setRotatePassModalOpen(true);
                      }}
                    >
                      <KeyRound size={14} /> Change passphrase
                    </Button>
                  </div>
                ) : null}

                {unencryptedRecordCount > 0 && canWrite ? (
                  <div className="settings-row">
                    <div className="settings-row-main settings-row-body">
                      <strong style={{ fontSize: '0.88rem' }}>
                        Encrypt legacy records ({unencryptedRecordCount})
                      </strong>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        Found {unencryptedRecordCount} older plaintext{' '}
                        {unencryptedRecordCount === 1 ? 'record' : 'records'} created
                        before E2EE was enabled.
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      className="settings-row-action-single"
                      disabled={vaultBusy}
                      onClick={() => {
                        void encryptLegacyRecords().then((count) => {
                          if (count > 0) {
                            setVaultBannerMsg(
                              `Encrypted ${count} legacy ${count === 1 ? 'record' : 'records'} with AES-256-GCM.`
                            );
                          }
                        });
                      }}
                    >
                      <ShieldCheck size={14} />{' '}
                      {vaultBusy ? 'Encrypting…' : 'Encrypt now'}
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          ) : null}

          <Card padded className="stack-md">
            <div className="flex-between flex-wrap settings-card-split">
              <div className="flex-row settings-row-main">
                <Smartphone size={20} className="text-positive" style={{ flexShrink: 0 }} />
                <div className="settings-row-body">
                  <h2 className="card-title">Install Homefolio</h2>
                  <p className="card-subtitle">
                    {pwa.isInstalled
                      ? 'Installed on this device.'
                      : 'Add Homefolio to your phone or desktop home screen for quick, app-like access.'}
                  </p>
                </div>
              </div>
              {pwa.isInstalled ? (
                <Badge tone="active">Installed</Badge>
              ) : pwa.canPromptInstall ? (
                <Button
                  variant="primary"
                  size="sm"
                  className="settings-row-action-single"
                  onClick={() => void pwa.promptInstall()}
                >
                  Install App
                </Button>
              ) : (
                <Badge tone="neutral">Use browser “Add to Home Screen”</Badge>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Account"
              subtitle={
                authUser
                  ? `${currentMember.displayName} · ${authUser.email}`
                  : currentMember.displayName
              }
            />
            <div className="list-divider">
              <div className="settings-row">
                <div className="settings-row-main settings-row-body">
                  <strong style={{ fontSize: '0.88rem' }}>Join another household</strong>
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                    Have an invite code from a family member? Enter it to join their
                    household.
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="settings-row-action-single"
                  onClick={() => {
                    setJoinLocalError('');
                    clearAuthError();
                    setJoinModalOpen(true);
                  }}
                >
                  <KeyRound size={14} /> Enter invite code
                </Button>
              </div>

              <div className="settings-row">
                <div className="settings-row-main settings-row-body">
                  <strong style={{ fontSize: '0.88rem' }}>Sign out</strong>
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                    Sign out of your Google account on this device.
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="settings-row-action-single"
                  onClick={() => setSignOutConfirmOpen(true)}
                >
                  <LogOut size={14} /> Sign out
                </Button>
              </div>
            </div>
          </Card>

          {canManageHousehold ? (
            <Card className="danger-card" padded>
              <div className="flex-between flex-wrap settings-danger-row">
                <div className="settings-row-main settings-row-body">
                  <h2 className="card-title text-danger">Danger zone</h2>
                  <p className="card-subtitle">
                    Permanently delete all loans, insurance policies, investments,
                    documents, reminders, and contacts from this household.
                  </p>
                </div>
                <Button
                  variant="danger-soft"
                  size="sm"
                  onClick={() => setClearConfirmOpen(true)}
                >
                  <Trash2 size={14} /> Clear all records
                </Button>
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}
      </div>

      {contactModalOpen ? (
        <ContactFormModal
          open={contactModalOpen}
          onClose={() => {
            setContactModalOpen(false);
            setEditingContact(undefined);
          }}
          editing={editingContact}
        />
      ) : null}

      <Modal
        open={joinModalOpen}
        onClose={() => {
          setJoinLocalError('');
          clearAuthError();
          setJoinModalOpen(false);
        }}
        title="Join a family household"
        subtitle={
          authUser
            ? `Enter the invite code shared with ${authUser.email}`
            : 'Enter the invite code shared with you'
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setJoinModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="settings-join-form"
              disabled={authBusy}
            >
              {authBusy ? 'Joining…' : 'Join household'}
            </Button>
          </>
        }
      >
        <form
          id="settings-join-form"
          className="form-stack"
          onSubmit={(e) => void handleJoinSubmit(e)}
          noValidate
        >
          <TextField
            id="settings-invite-code"
            label="Invite code"
            required
            placeholder="HF-XXXX-XXXX"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            error={joinLocalError || authError || undefined}
            autoFocus
          />
        </form>
      </Modal>

      <Modal
        open={addPasskeyModalOpen}
        onClose={() => {
          setPasskeyLocalError('');
          cancelPasskeyEnrollment();
          setAddPasskeyModalOpen(false);
        }}
        title={
          passkeyEnrollment?.source === 'settings'
            ? passkeyEnrollment.stage === 'verify'
              ? 'Verify Passkey (Step 2 of 2)'
              : 'Create Synced Passkey'
            : 'Add Passkey Quick Unlock'
        }
        subtitle="Uses WebAuthn PRF so your passkey syncs across devices while Firestore stores only an encrypted key wrapper."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setPasskeyLocalError('');
                cancelPasskeyEnrollment();
                setAddPasskeyModalOpen(false);
              }}
              disabled={vaultBusy}
            >
              Cancel
            </Button>
            {passkeyEnrollment?.source === 'settings' ? (
              <Button
                variant="primary"
                type="button"
                disabled={vaultBusy}
                onClick={() => {
                  setPasskeyLocalError('');
                  clearVaultError();
                  void runPasskeyEnrollmentStep().then((outcome) => {
                    if (outcome === 'done') {
                      setPasskeyVerifyPassInput('');
                      setAddPasskeyModalOpen(false);
                      setVaultBannerMsg(
                        'Passkey quick unlock enabled and synced for this household.'
                      );
                    }
                  });
                }}
              >
                <Fingerprint size={15} />
                {vaultBusy
                  ? passkeyEnrollment.stage === 'verify'
                    ? 'Verifying passkey…'
                    : 'Waiting for passkey…'
                  : passkeyEnrollment.stage === 'verify'
                    ? 'Verify Passkey'
                    : 'Create Passkey'}
              </Button>
            ) : (
              <Button
                variant="primary"
                type="submit"
                form="settings-add-passkey-form"
                disabled={vaultBusy}
              >
                {vaultBusy ? 'Verifying…' : 'Continue'}
              </Button>
            )}
          </>
        }
      >
        {passkeyEnrollment?.source === 'settings' ? (
          <div className="form-stack">
            <NoticeBanner tone="info">
              {passkeyEnrollment.stage === 'verify' ? (
                <>
                  Passkey created for <strong>{passkeyEnrollment.label}</strong>. Tap{' '}
                  <strong>Verify Passkey</strong> once more so your device can complete
                  PRF key derivation.
                </>
              ) : (
                <>
                  Passphrase verified for <strong>{passkeyEnrollment.label}</strong>. Tap{' '}
                  <strong>Create Passkey</strong> to register with Face ID, Touch ID, or
                  device lock.
                </>
              )}
            </NoticeBanner>
            {passkeyLocalError || vaultError ? (
              <span className="field-error" role="alert">
                {passkeyLocalError || vaultError}
              </span>
            ) : null}
          </div>
        ) : (
          <form
            id="settings-add-passkey-form"
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              setPasskeyLocalError('');
              clearVaultError();
              if (!passkeyVerifyPassInput) {
                setPasskeyLocalError(
                  'Enter your current vault passphrase to authorize this passkey.'
                );
                return;
              }
              void preparePasskeyEnrollment(
                passkeyVerifyPassInput,
                passkeyLabelInput
              ).then((ok) => {
                if (ok) {
                  setPasskeyVerifyPassInput('');
                }
              });
            }}
            noValidate
          >
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={`homefolio-vault:${workspace.household.id}`}
              readOnly
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />
            <TextField
              id="settings-passkey-label"
              label="Passkey name"
              placeholder="e.g. iPhone · Safari or MacBook"
              value={passkeyLabelInput}
              onChange={(e) => setPasskeyLabelInput(e.target.value)}
              disabled={vaultBusy}
            />
            <TextField
              id="settings-passkey-verify"
              label="Current vault passphrase"
              type="password"
              autoComplete="current-password"
              required
              placeholder="Confirm your household vault passphrase"
              value={passkeyVerifyPassInput}
              onChange={(e) => setPasskeyVerifyPassInput(e.target.value)}
              disabled={vaultBusy}
              autoFocus
              error={passkeyLocalError || vaultError || undefined}
              help="Required once to unlock your key before creating the passkey."
            />
          </form>
        )}
      </Modal>

      <Modal
        open={rotatePassModalOpen}
        onClose={() => {
          setPassLocalError('');
          clearVaultError();
          setRotatePassModalOpen(false);
        }}
        title="Change Household Vault Passphrase"
        subtitle="Share the updated passphrase with family members who access this household."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setRotatePassModalOpen(false)}
              disabled={vaultBusy}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="settings-rotate-pass-form"
              disabled={vaultBusy}
            >
              {vaultBusy ? 'Updating…' : 'Update passphrase'}
            </Button>
          </>
        }
      >
        <form
          id="settings-rotate-pass-form"
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            setPassLocalError('');
            clearVaultError();
            if (!currPassInput) {
              setPassLocalError('Enter your current vault passphrase.');
              return;
            }
            const err = validateVaultPassphrase(nextPassInput);
            if (err) {
              setPassLocalError(err);
              return;
            }
            if (nextPassInput !== confirmNextPassInput) {
              setPassLocalError('New passphrases do not match.');
              return;
            }
            void changeVaultPassphrase(currPassInput, nextPassInput).then((ok) => {
              if (ok) {
                setCurrPassInput('');
                setNextPassInput('');
                setConfirmNextPassInput('');
                setRotatePassModalOpen(false);
                setVaultBannerMsg('Household Vault Passphrase updated successfully.');
              }
            });
          }}
          noValidate
        >
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={`homefolio-vault:${workspace.household.id}`}
            readOnly
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          />
          <TextField
            id="settings-curr-pass"
            label="Current vault passphrase"
            type="password"
            autoComplete="current-password"
            required
            value={currPassInput}
            onChange={(e) => setCurrPassInput(e.target.value)}
            disabled={vaultBusy}
            autoFocus
          />
          <NewPassphraseFields
            idPrefix="settings-rotate"
            label="New vault passphrase"
            confirmLabel="Confirm new passphrase"
            value={nextPassInput}
            onChange={setNextPassInput}
            confirmValue={confirmNextPassInput}
            onConfirmChange={setConfirmNextPassInput}
            disabled={vaultBusy}
            error={passLocalError || vaultError || undefined}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        onConfirm={clearAllHouseholdRecords}
        title="Clear all household records?"
        description="This permanently removes all loans, insurance policies, investments, documents, reminders, and contacts from this household. Family members will remain attached."
        confirmLabel="Clear everything"
        requireTypedText={workspace.household.name}
      />

      <ConfirmDialog
        open={signOutConfirmOpen}
        onClose={() => setSignOutConfirmOpen(false)}
        onConfirm={signOut}
        title="Sign out of Homefolio?"
        description="You can sign back in anytime with your Google account."
        confirmLabel="Sign out"
        tone="primary"
      />

      <ConfirmDialog
        open={Boolean(inviteToRevoke)}
        onClose={() => setInviteToRevoke(null)}
        onConfirm={() => {
          if (inviteToRevoke) revokeInvite(inviteToRevoke.id);
        }}
        title={`Revoke invite for ${inviteToRevoke?.inviteeName ?? 'family member'}?`}
        description={`Code ${inviteToRevoke?.inviteCode ?? ''} will stop working immediately. You can always create a new invite later.`}
        confirmLabel="Revoke invite"
        tone="danger"
      />

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        onClose={() => setMemberToRemove(null)}
        onConfirm={() => {
          if (memberToRemove) removeMember(memberToRemove.uid);
        }}
        title={`Remove ${memberToRemove?.displayName ?? 'member'}?`}
        description="They will no longer be able to view or edit records in this household, and their access to shared documents will be removed."
        confirmLabel="Remove access"
        tone="danger"
      />
    </div>
  );
}
