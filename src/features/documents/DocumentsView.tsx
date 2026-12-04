import { useMemo, useState } from 'react';
import {
  Folder,
  FolderLock,
  HardDrive,
  Lock,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { DOCUMENT_CATEGORY_LABELS, DRIVE_FOLDERS } from '../../data/labels';
import type {
  AppRoute,
  DocumentCategory,
  HouseholdDocument,
  LinkedEntityType,
} from '../../types/finance';
import { formatDate, formatFileSize } from '../../utils/format';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { UploadDocumentModal } from './UploadDocumentModal';
import './DocumentsView.css';

interface DocumentsViewProps {
  onNavigate: (route: AppRoute) => void;
  onOpenShare: () => void;
}

export function DocumentsView({ onNavigate, onOpenShare }: DocumentsViewProps) {
  const { workspace, canWrite, getOwnerLabel } = useHousehold();
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<DocumentCategory | 'all'>('all');
  const [moduleFilter, setModuleFilter] = useState<LinkedEntityType | 'all'>('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);

  const previewDoc: HouseholdDocument | null = previewDocId
    ? workspace.documents.find((d) => d.id === previewDocId) ?? null
    : null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.documents.filter((doc) => {
      if (folderFilter !== 'all' && doc.driveFolder !== folderFilter) return false;
      if (categoryFilter !== 'all' && doc.category !== categoryFilter) return false;
      if (
        moduleFilter !== 'all' &&
        !doc.links.some((lnk) => lnk.entityType === moduleFilter)
      ) {
        return false;
      }
      if (
        q &&
        !doc.title.toLowerCase().includes(q) &&
        !doc.issuer.toLowerCase().includes(q) &&
        !doc.fileName.toLowerCase().includes(q) &&
        !(doc.notes ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace.documents, folderFilter, categoryFilter, moduleFilter, search]);

  const resolveLinkName = (type: LinkedEntityType, id: string): string => {
    if (type === 'loan') {
      return workspace.loans.find((l) => l.id === id)?.name ?? 'Loan';
    }
    if (type === 'insurance') {
      return workspace.policies.find((p) => p.id === id)?.policyName ?? 'Policy';
    }
    return workspace.investments.find((i) => i.id === id)?.name ?? 'Investment';
  };

  const { drive } = workspace.household;
  const sharedCount = workspace.members.filter((m) => m.driveAccessGranted).length;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Documents</h1>
          <p className="page-desc">
            Private policy PDFs, sanction letters, statements, and claim e-cards backed by
            Google Drive.
          </p>
        </div>
        {canWrite ? (
          <Button variant="primary" onClick={() => setUploadOpen(true)}>
            <Plus size={16} /> Upload document
          </Button>
        ) : null}
      </div>

      {/* Google Drive Vault Status Strip */}
      <div className="drive-banner">
        <div className="drive-banner-left">
          <div className="drive-icon-box" aria-hidden="true">
            <HardDrive size={20} />
          </div>
          <div className="stack-xs" style={{ minWidth: 0 }}>
            <div className="flex-row flex-wrap">
              <strong style={{ fontSize: '0.94rem' }}>
                Google Drive · /{drive.rootFolderName}
              </strong>
              <Badge tone={drive.connected ? 'active' : 'warn'}>
                <Lock size={10} /> {drive.connected ? 'Private' : 'Ready to connect'}
              </Badge>
              <Badge tone="neutral">Scope: drive.file</Badge>
            </div>
            <p className="text-muted" style={{ fontSize: '0.79rem' }}>
              Zero public download URLs. Shared strictly with {sharedCount} authenticated
              family {sharedCount === 1 ? 'member' : 'members'}. Allowed: PDF, PNG, JPG,
              WEBP (max 10 MB).
            </p>
          </div>
        </div>
        <div className="flex-row flex-wrap">
          <Button variant="secondary" size="sm" onClick={onOpenShare}>
            <Users size={14} /> Manage Drive sharing
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onNavigate({ page: 'settings', tab: 'integrations' })}
          >
            Drive settings
          </Button>
        </div>
      </div>

      {/* Drive Subfolder Filter Pills */}
      <div className="drive-folder-strip" aria-label="Google Drive folders">
        <button
          type="button"
          className={`chip ${folderFilter === 'all' ? 'active' : ''}`.trim()}
          onClick={() => setFolderFilter('all')}
        >
          <Folder size={13} /> All folders ({workspace.documents.length})
        </button>
        {DRIVE_FOLDERS.map((folder) => {
          const short = folder.split('/').pop() ?? folder;
          const count = workspace.documents.filter((d) => d.driveFolder === folder).length;
          return (
            <button
              key={folder}
              type="button"
              className={`chip ${folderFilter === folder ? 'active' : ''}`.trim()}
              onClick={() => setFolderFilter(folder)}
            >
              <Folder size={13} /> {short} ({count})
            </button>
          );
        })}
      </div>

      {/* Search & Filter Row */}
      <div className="toolbar">
        <div className="search-input-wrap">
          <Search size={15} />
          <input
            type="search"
            placeholder="Search title, issuer, filename, notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search documents"
          />
        </div>

        <div className="filter-row">
          {(
            [
              ['all', 'All linked'],
              ['loan', 'Loans'],
              ['insurance', 'Insurance'],
              ['investment', 'Investments'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`chip ${moduleFilter === key ? 'active' : ''}`.trim()}
              onClick={() => setModuleFilter(key)}
            >
              {label}
            </button>
          ))}

          <select
            className="chip"
            style={{ paddingRight: 10, cursor: 'pointer' }}
            aria-label="Filter by document category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as DocumentCategory | 'all')
            }
          >
            <option value="all">All categories</option>
            {(Object.keys(DOCUMENT_CATEGORY_LABELS) as DocumentCategory[]).map((key) => (
              <option key={key} value={key}>
                {DOCUMENT_CATEGORY_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderLock size={22} />}
            title="No documents found"
            description={
              workspace.documents.length === 0
                ? 'Upload policy bonds, loan sanction letters, and CAS statements to link them directly to your household records.'
                : 'Try clearing a folder, category, or search filter.'
            }
            action={
              canWrite && workspace.documents.length === 0 ? (
                <Button variant="primary" onClick={() => setUploadOpen(true)}>
                  <Plus size={15} /> Upload first document
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="doc-grid">
          {filtered.map((doc) => {
            const owner = getOwnerLabel(doc.ownerLabelId);
            const isPdf = doc.mimeType === 'application/pdf';
            return (
              <Card
                key={doc.id}
                interactive
                className="doc-card"
                onClick={() => setPreviewDocId(doc.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPreviewDocId(doc.id);
                  }
                }}
              >
                <div className="doc-card-head">
                  <div className={`doc-file-badge ${isPdf ? 'pdf' : 'img'}`}>
                    {isPdf ? 'PDF' : 'IMG'}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="flex-row flex-wrap" style={{ marginBottom: 3 }}>
                      <Badge tone="neutral">{DOCUMENT_CATEGORY_LABELS[doc.category]}</Badge>
                      <OwnerChip owner={owner} />
                      {doc.syncStatus === 'local_session' ? (
                        <Badge tone="goal">Session upload</Badge>
                      ) : null}
                    </div>
                    <h2 className="doc-title">{doc.title}</h2>
                    <div className="doc-filename truncate">
                      {doc.issuer} · {doc.fileName} · {formatFileSize(doc.fileSizeBytes)}
                    </div>
                  </div>
                </div>

                <div className="doc-drive-path">
                  <HardDrive size={12} style={{ flexShrink: 0 }} />
                  <span className="truncate">{doc.driveFolder}</span>
                </div>

                {doc.links.length > 0 ? (
                  <div className="flex-row flex-wrap">
                    {doc.links.map((lnk) => (
                      <button
                        key={`${lnk.entityType}-${lnk.entityId}`}
                        type="button"
                        className="link-chip"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate({
                            page:
                              lnk.entityType === 'loan'
                                ? 'loans'
                                : lnk.entityType === 'insurance'
                                  ? 'insurance'
                                  : 'investments',
                            id: lnk.entityId,
                          });
                        }}
                      >
                        <span className="truncate" style={{ maxWidth: 200 }}>
                          {resolveLinkName(lnk.entityType, lnk.entityId)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="doc-card-foot">
                  <span>Uploaded {formatDate(doc.uploadedAt)}</span>
                  {doc.expiryDate ? (
                    <span>Exp {formatDate(doc.expiryDate)}</span>
                  ) : (
                    <span>Tap to open</span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <UploadDocumentModal open={uploadOpen} onClose={() => setUploadOpen(false)} />
      <DocumentPreviewModal
        document={previewDoc}
        onClose={() => setPreviewDocId(null)}
        onNavigate={onNavigate}
      />
    </div>
  );
}
