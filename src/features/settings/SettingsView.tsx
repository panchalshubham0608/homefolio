import { useState, type FormEvent } from 'react';
import {
  Check,
  Cloud,
  Database,
  Download,
  Edit3,
  HardDrive,
  LogOut,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { getFirebaseEnvSummary } from '../../config/firebaseEnv';
import { useHousehold } from '../../context/HouseholdContext';
import { MEMBER_ROLE_LABELS, OWNER_SWATCHES } from '../../data/labels';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { INTEGRATION_ARCHITECTURE_NOTES } from '../../services/storageAdapter';
import type { AppRoute, EmergencyContact } from '../../types/finance';
import { exportHouseholdJson, exportSummaryCsv } from '../../utils/export';
import { formatDate, getInitials } from '../../utils/format';
import { maskEmail } from '../../utils/mask';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { SelectField, TextField } from '../../components/ui/Field';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { ContactFormModal } from './ContactFormModal';
import './SettingsView.css';

type SettingsTab = 'sharing' | 'contacts' | 'integrations' | 'export' | 'account';

interface SettingsViewProps {
  activeTab?: SettingsTab;
  onNavigate: (route: AppRoute) => void;
  onOpenShare: () => void;
}

export function SettingsView({
  activeTab = 'sharing',
  onNavigate,
  onOpenShare,
}: SettingsViewProps) {
  const {
    workspace,
    currentMember,
    canWrite,
    canManageHousehold,
    updateHouseholdMeta,
    updateSettings,
    addOwnerLabel,
    removeOwnerLabel,
    switchActiveMember,
    deleteContact,
    startOnboarding,
    resetSampleData,
    clearAllHouseholdRecords,
    signOut,
  } = useHousehold();

  const pwa = usePwaInstall();
  const firebaseEnv = getFirebaseEnvSummary();

  const [hhName, setHhName] = useState(workspace.household.name);
  const [driveFolder, setDriveFolder] = useState(workspace.household.drive.rootFolderName);
  const [savedProfile, setSavedProfile] = useState(false);

  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelRel, setNewLabelRel] = useState('Child');

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<EmergencyContact | undefined>();
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState('');

  const setTab = (tab: SettingsTab) => {
    onNavigate({ page: 'settings', tab });
  };

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    if (!hhName.trim()) return;
    updateHouseholdMeta({ name: hhName, driveFolderName: driveFolder });
    setSavedProfile(true);
    window.setTimeout(() => setSavedProfile(false), 2000);
  };

  const handleAddLabel = (e: FormEvent) => {
    e.preventDefault();
    if (!newLabelName.trim()) return;
    const color =
      OWNER_SWATCHES[workspace.ownerLabels.length % OWNER_SWATCHES.length];
    addOwnerLabel({ name: newLabelName.trim(), relationship: newLabelRel, color });
    setNewLabelName('');
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Users }> = [
    { id: 'sharing', label: 'Household & Sharing', icon: Users },
    { id: 'contacts', label: 'Contacts', icon: Phone },
    { id: 'integrations', label: 'Firestore & Drive', icon: Cloud },
    { id: 'export', label: 'Export & Backup', icon: Download },
    { id: 'account', label: 'Account & App', icon: ShieldCheck },
  ];

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-desc">
            Manage household sharing, record owner labels, Firebase/Drive integration
            readiness, and backups.
          </p>
        </div>
        <Button variant="soft" size="sm" onClick={onOpenShare}>
          <UserPlus size={14} /> Share with family
        </Button>
      </div>

      <div className="tabs-bar" role="tablist" aria-label="Settings sections">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`.trim()}
              onClick={() => setTab(tab.id)}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Household & Family Sharing */}
      {activeTab === 'sharing' ? (
        <div className="stack-lg">
          <Card>
            <CardHeader
              title="Household profile & preferences"
              subtitle={`Currency: ${workspace.household.defaultCurrency} (₹) · Created ${formatDate(workspace.household.createdAt)}`}
            />
            <form className="card-pad form-stack" onSubmit={handleSaveProfile}>
              <div className="form-grid-2">
                <TextField
                  id="set-hh-name"
                  label="Household name"
                  value={hhName}
                  onChange={(e) => setHhName(e.target.value)}
                  disabled={!canManageHousehold}
                />
                <TextField
                  id="set-drive-folder"
                  label="Google Drive root folder name"
                  value={driveFolder}
                  onChange={(e) => setDriveFolder(e.target.value)}
                  disabled={!canManageHousehold}
                />
              </div>

              <div className="form-grid-2">
                <SelectField
                  id="set-stale-days"
                  label="Mark records stale after"
                  value={String(workspace.household.settings.staleThresholdDays)}
                  onChange={(e) =>
                    updateSettings({ staleThresholdDays: Number(e.target.value) })
                  }
                  disabled={!canWrite}
                >
                  <option value="30">30 days</option>
                  <option value="60">60 days</option>
                  <option value="90">90 days</option>
                  <option value="180">180 days</option>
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
                  <option value="12">Next 12 months (PRD default)</option>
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
                <div className="flex-row">
                  <Button type="submit" variant="primary" size="sm">
                    {savedProfile ? (
                      <>
                        <Check size={14} /> Saved
                      </>
                    ) : (
                      'Save household profile'
                    )}
                  </Button>
                </div>
              ) : null}
            </form>
          </Card>

          <Card>
            <CardHeader
              title={`Family members (${workspace.members.length})`}
              subtitle="Invite your spouse or family members and manage permissions"
              action={
                <Button variant="primary" size="sm" onClick={onOpenShare}>
                  <UserPlus size={14} /> Invite / Manage
                </Button>
              }
            />
            <div className="list-divider">
              {workspace.members.map((m) => (
                <div key={m.uid} className="settings-row">
                  <div className="flex-row">
                    <span className="avatar-circle lg">{getInitials(m.displayName)}</span>
                    <div>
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
                          <Badge tone="neutral">Current session</Badge>
                        ) : null}
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        {maskEmail(m.email)} · {m.relationship} ·{' '}
                        {m.driveAccessGranted ? 'Drive vault shared' : 'No Drive access'}
                      </div>
                    </div>
                  </div>
                  {m.uid !== currentMember.uid ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => switchActiveMember(m.uid)}
                    >
                      Switch to view as {m.displayName.split(' ')[0]}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Record owner labels"
              subtitle="Tag loans, policies, investments, and documents by person (even without a login)"
            />
            <div className="card-pad stack-md">
              <div className="grid-2">
                {workspace.ownerLabels.map((lbl) => (
                  <div key={lbl.id} className="owner-label-chip-row">
                    <div className="flex-row">
                      <span className="owner-dot" style={{ backgroundColor: lbl.color }} />
                      <div>
                        <strong style={{ fontSize: '0.86rem' }}>{lbl.name}</strong>
                        <span className="text-muted" style={{ fontSize: '0.76rem', marginLeft: 6 }}>
                          {lbl.relationship}
                        </span>
                      </div>
                    </div>
                    {canManageHousehold && workspace.ownerLabels.length > 1 ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove owner label ${lbl.name}`}
                        onClick={() => removeOwnerLabel(lbl.id)}
                      >
                        <Trash2 size={14} />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>

              {canManageHousehold ? (
                <form className="form-grid-2" onSubmit={handleAddLabel}>
                  <TextField
                    id="set-new-lbl"
                    label="Add person / label"
                    placeholder="e.g. Mom, Aarav, HUF"
                    value={newLabelName}
                    onChange={(e) => setNewLabelName(e.target.value)}
                  />
                  <div className="flex-row" style={{ alignItems: 'flex-end' }}>
                    <div style={{ flex: 1 }}>
                      <SelectField
                        id="set-new-rel"
                        label="Relationship"
                        value={newLabelRel}
                        onChange={(e) => setNewLabelRel(e.target.value)}
                      >
                        <option value="Spouse">Spouse / Partner</option>
                        <option value="Child">Child</option>
                        <option value="Parent">Parent</option>
                        <option value="Joint">Joint</option>
                        <option value="Other">Other</option>
                      </SelectField>
                    </div>
                    <Button type="submit" variant="secondary" style={{ height: 40 }}>
                      <Plus size={14} /> Add
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>
          </Card>
        </div>
      ) : null}

      {/* TAB 2: Emergency Contacts */}
      {activeTab === 'contacts' ? (
        <Card>
          <CardHeader
            title={`Emergency & provider contacts (${workspace.contacts.length})`}
            subtitle="Surfaced prominently in the read-only Emergency Guide"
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
              No contacts added yet.
            </div>
          ) : (
            <div className="list-divider">
              {workspace.contacts.map((c) => (
                <div key={c.id} className="settings-row">
                  <div style={{ minWidth: 0 }}>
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
                      <div className="text-secondary" style={{ fontSize: '0.78rem', marginTop: 2 }}>
                        {c.notes}
                      </div>
                    ) : null}
                  </div>
                  {canWrite ? (
                    <div className="flex-row">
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

      {/* TAB 3: Integrations (Firebase Auth, Firestore & Google Drive) */}
      {activeTab === 'integrations' ? (
        <div className="stack-md">
          <NoticeBanner tone="info">
            Environment variables are loaded from your gitignored <code>.env.local</code>{' '}
            file via <code>src/config/firebaseEnv.ts</code> — zero keys are hardcoded in
            source code. Live SDK wiring comes in the next step.
          </NoticeBanner>

          <Card className="integration-card">
            <div className="flex-between flex-wrap">
              <div className="flex-row">
                <ShieldCheck size={19} className="text-positive" />
                <div>
                  <h2 className="card-title">{INTEGRATION_ARCHITECTURE_NOTES.auth.provider}</h2>
                  <p className="card-subtitle">
                    {firebaseEnv.configured
                      ? `Env configured · Auth domain: ${firebaseEnv.authDomain}`
                      : 'Env variables pending (.env.local)'}
                  </p>
                </div>
              </div>
              <Badge tone={firebaseEnv.configured ? 'active' : 'warn'}>
                {firebaseEnv.configured ? 'Env Ready' : 'Not Configured'}
              </Badge>
            </div>
            <ul className="integration-list">
              {INTEGRATION_ARCHITECTURE_NOTES.auth.securityControls.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Card>

          <Card className="integration-card">
            <div className="flex-between flex-wrap">
              <div className="flex-row">
                <Database size={19} className="text-positive" />
                <div>
                  <h2 className="card-title">{INTEGRATION_ARCHITECTURE_NOTES.database.provider}</h2>
                  <p className="card-subtitle">
                    {firebaseEnv.configured
                      ? `Project ID: ${firebaseEnv.projectId} · Ready to connect`
                      : `Missing: ${firebaseEnv.missingKeys.join(', ')}`}
                  </p>
                </div>
              </div>
              <Badge tone={firebaseEnv.configured ? 'active' : 'warn'}>
                {firebaseEnv.configured ? 'Env Ready' : 'Missing Env'}
              </Badge>
            </div>
            <ul className="integration-list">
              {INTEGRATION_ARCHITECTURE_NOTES.database.securityControls.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Card>

          <Card className="integration-card">
            <div className="flex-between flex-wrap">
              <div className="flex-row">
                <HardDrive size={19} className="text-positive" />
                <div>
                  <h2 className="card-title">{INTEGRATION_ARCHITECTURE_NOTES.storage.provider}</h2>
                  <p className="card-subtitle">
                    Folder: /{workspace.household.drive.rootFolderName} ·{' '}
                    {firebaseEnv.driveClientConfigured
                      ? 'OAuth Client ID configured'
                      : 'Set VITE_GOOGLE_DRIVE_CLIENT_ID when ready'}
                  </p>
                </div>
              </div>
              <div className="flex-row">
                <Badge tone={workspace.household.drive.connected ? 'active' : 'neutral'}>
                  {workspace.household.drive.connected ? 'Connected' : 'Disconnected'}
                </Badge>
                {canManageHousehold ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      updateHouseholdMeta({
                        driveConnected: !workspace.household.drive.connected,
                      })
                    }
                  >
                    {workspace.household.drive.connected
                      ? 'Simulate disconnect'
                      : 'Simulate connect'}
                  </Button>
                ) : null}
              </div>
            </div>
            <ul className="integration-list">
              {INTEGRATION_ARCHITECTURE_NOTES.storage.securityControls.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Card>
        </div>
      ) : null}

      {/* TAB 4: Export & Backup */}
      {activeTab === 'export' ? (
        <div className="stack-md">
          <NoticeBanner tone="warn" title="Store exported files securely">
            Downloaded JSON and CSV backups are unencrypted snapshots of your household
            records. Save them only to encrypted storage or your private Google Drive
            folder.
          </NoticeBanner>

          <div className="grid-2">
            <Card padded className="stack-md">
              <div>
                <h2 className="card-title">Full household backup (JSON)</h2>
                <p className="card-subtitle">
                  Schema v1.0 including loans, balance history, policies, investments,
                  valuation snapshots, document metadata, reminders, and contacts.
                </p>
              </div>
              <Button
                variant="primary"
                onClick={() => {
                  exportHouseholdJson(workspace);
                  setExportStatus('JSON backup downloaded.');
                }}
              >
                <Download size={15} /> Download JSON backup
              </Button>
            </Card>

            <Card padded className="stack-md">
              <div>
                <h2 className="card-title">Spreadsheet summary (CSV)</h2>
                <p className="card-subtitle">
                  Consolidated register of loans, insurance, and investments with
                  spreadsheet formula-injection protection enabled.
                </p>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  exportSummaryCsv(workspace);
                  setExportStatus('CSV summary downloaded.');
                }}
              >
                <Download size={15} /> Download CSV summary
              </Button>
            </Card>
          </div>

          {exportStatus ? (
            <div className="badge badge-active" style={{ alignSelf: 'flex-start', padding: '6px 10px' }}>
              <Check size={14} /> {exportStatus}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 5: Account, PWA & Danger Zone */}
      {activeTab === 'account' ? (
        <div className="stack-lg">
          <Card padded className="stack-md">
            <div className="flex-between flex-wrap">
              <div className="flex-row">
                <Smartphone size={20} className="text-positive" />
                <div>
                  <h2 className="card-title">Install Homefolio (PWA)</h2>
                  <p className="card-subtitle">
                    {pwa.isInstalled
                      ? 'Running as an installed standalone app.'
                      : 'Install on desktop or mobile home screen for an app-like experience. Offline cache is restricted strictly to static app-shell assets.'}
                  </p>
                </div>
              </div>
              {pwa.isInstalled ? (
                <Badge tone="active">Installed</Badge>
              ) : pwa.canPromptInstall ? (
                <Button variant="primary" size="sm" onClick={() => void pwa.promptInstall()}>
                  Install App
                </Button>
              ) : (
                <Badge tone="neutral">Use browser “Add to Home Screen”</Badge>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Preview & session controls"
              subtitle="Test the first-time setup wizard, reset illustrative data, or sign out"
            />
            <div className="list-divider">
              <div className="settings-row">
                <div>
                  <strong style={{ fontSize: '0.88rem' }}>Create a fresh household profile</strong>
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                    Walk through the 3-step onboarding &amp; family invite flow.
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={startOnboarding}>
                  Open setup wizard
                </Button>
              </div>

              <div className="settings-row">
                <div>
                  <strong style={{ fontSize: '0.88rem' }}>Restore illustrative sample data</strong>
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                    Reload the Mehta Household example dataset (PRD Appendix A).
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setResetConfirmOpen(true)}
                >
                  <RefreshCw size={14} /> Reset sample data
                </Button>
              </div>

              <div className="settings-row">
                <div>
                  <strong style={{ fontSize: '0.88rem' }}>Sign out</strong>
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                    Clears all in-memory state and reloads cleanly to the sign-in screen.
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSignOutConfirmOpen(true)}
                >
                  <LogOut size={14} /> Sign out
                </Button>
              </div>
            </div>
          </Card>

          {canManageHousehold ? (
            <Card className="danger-card" padded>
              <div className="flex-between flex-wrap">
                <div>
                  <h2 className="card-title text-danger">Danger zone</h2>
                  <p className="card-subtitle">
                    Clear all loans, insurance policies, investments, documents, and
                    reminders from this workspace while keeping members intact.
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

      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={resetSampleData}
        title="Restore sample household data?"
        description="Any in-memory edits you made during this preview session will be replaced with the illustrative Mehta Household dataset."
        confirmLabel="Restore sample data"
        tone="primary"
      />

      <ConfirmDialog
        open={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        onConfirm={clearAllHouseholdRecords}
        title="Clear all household financial records?"
        description="This deletes all loans, insurance policies, investments, document links, reminders, and contacts from memory."
        confirmLabel="Clear everything"
        requireTypedText={workspace.household.name}
      />

      <ConfirmDialog
        open={signOutConfirmOpen}
        onClose={() => setSignOutConfirmOpen(false)}
        onConfirm={signOut}
        title="Sign out of Homefolio?"
        description="Signing out clears all client-side state and returns you to the sign-in screen."
        confirmLabel="Sign out"
        tone="primary"
      />
    </div>
  );
}
