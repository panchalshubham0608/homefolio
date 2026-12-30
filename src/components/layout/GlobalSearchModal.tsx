import { useMemo, useState } from 'react';
import { CheckSquare, FolderLock, Landmark, Phone, Search, Shield, TrendingUp } from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { useMarketQuotes } from '../../context/MarketQuotesContext';
import { REMINDER_TYPE_LABELS } from '../../data/labels';
import { resolveInvestmentValuation } from '../../features/investments/stockMath';
import type { AppRoute } from '../../types/finance';
import { formatDate, formatINR } from '../../utils/format';
import { Modal } from '../ui/Modal';
import './GlobalSearchModal.css';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  onNavigate,
}: GlobalSearchModalProps) {
  const { workspace } = useHousehold();
  const { quotesBySymbol, usdInrRate } = useMarketQuotes();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        loans: workspace.loans.slice(0, 3),
        policies: workspace.policies.slice(0, 3),
        investments: workspace.investments.slice(0, 3),
        tasks: workspace.reminders.filter((r) => r.status === 'open').slice(0, 3),
        documents: workspace.documents.slice(0, 3),
        contacts: [],
      };
    }

    return {
      loans: workspace.loans.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.lender.toLowerCase().includes(q) ||
          (l.assetAssociation ?? '').toLowerCase().includes(q)
      ),
      policies: workspace.policies.filter(
        (p) =>
          p.policyName.toLowerCase().includes(q) ||
          p.provider.toLowerCase().includes(q) ||
          p.nominees.some((n) => n.toLowerCase().includes(q)) ||
          (p.employerName ?? '').toLowerCase().includes(q)
      ),
      investments: workspace.investments.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.provider.toLowerCase().includes(q) ||
          (i.goalTag ?? '').toLowerCase().includes(q) ||
          (i.stock?.symbol ?? '').toLowerCase().includes(q) ||
          (i.stock?.exchange ?? '').toLowerCase().includes(q)
      ),
      tasks: workspace.reminders.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          (r.notes ?? '').toLowerCase().includes(q) ||
          (REMINDER_TYPE_LABELS[r.type] ?? '').toLowerCase().includes(q)
      ),
      documents: workspace.documents.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.issuer.toLowerCase().includes(q) ||
          d.fileName.toLowerCase().includes(q)
      ),
      contacts: workspace.contacts.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.organisation.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q)
      ),
    };
  }, [query, workspace]);

  const totalMatches =
    results.loans.length +
    results.policies.length +
    results.investments.length +
    results.tasks.length +
    results.documents.length +
    results.contacts.length;

  const go = (route: AppRoute) => {
    setQuery('');
    onClose();
    onNavigate(route);
  };

  return (
    <Modal open={open} onClose={onClose} title="Quick Search" size="md">
      <div className="global-search-input-bar">
        <Search size={18} className="text-muted" aria-hidden="true" />
        <input
          type="search"
          className="global-search-input"
          placeholder="Find loans, policies, nominees, investments, documents, contacts..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      {totalMatches === 0 ? (
        <p className="text-muted" style={{ textAlign: 'center', padding: '24px 8px', fontSize: '0.88rem' }}>
          No records match “{query}”.
        </p>
      ) : (
        <div className="stack-xs">
          {results.loans.length > 0 ? (
            <div>
              <div className="global-search-group-title">Loans</div>
              {results.loans.map((loan) => (
                <button
                  key={loan.id}
                  type="button"
                  className="global-search-row"
                  onClick={() => go({ page: 'loans', id: loan.id })}
                >
                  <Landmark size={16} className="text-muted" />
                  <div style={{ minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 550, fontSize: '0.87rem' }}>
                      {loan.name}
                    </div>
                    <div className="global-search-meta truncate">{loan.lender}</div>
                  </div>
                  <span className="global-search-value">{formatINR(loan.outstandingPrincipal, true)}</span>
                </button>
              ))}
            </div>
          ) : null}

          {results.policies.length > 0 ? (
            <div>
              <div className="global-search-group-title">Insurance Policies</div>
              {results.policies.map((pol) => (
                <button
                  key={pol.id}
                  type="button"
                  className="global-search-row"
                  onClick={() => go({ page: 'insurance', id: pol.id })}
                >
                  <Shield size={16} className="text-muted" />
                  <div style={{ minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 550, fontSize: '0.87rem' }}>
                      {pol.policyName}
                    </div>
                    <div className="global-search-meta truncate">{pol.provider}</div>
                  </div>
                  <span className="global-search-value">{formatINR(pol.sumAssured, true)}</span>
                </button>
              ))}
            </div>
          ) : null}

          {results.investments.length > 0 ? (
            <div>
              <div className="global-search-group-title">Investments</div>
              {results.investments.map((inv) => {
                const liveVal = resolveInvestmentValuation(
                  inv,
                  quotesBySymbol,
                  usdInrRate
                );
                return (
                  <button
                    key={inv.id}
                    type="button"
                    className="global-search-row"
                    onClick={() => go({ page: 'investments', id: inv.id })}
                  >
                    <TrendingUp size={16} className="text-muted" />
                    <div style={{ minWidth: 0 }}>
                      <div className="truncate" style={{ fontWeight: 550, fontSize: '0.87rem' }}>
                        {inv.stock ? `${inv.stock.symbol} · ${inv.name}` : inv.name}
                      </div>
                      <div className="global-search-meta truncate">
                        {inv.stock ? `${inv.stock.exchange} · ` : ''}
                        {inv.provider}
                      </div>
                    </div>
                    <span className="global-search-value">
                      {formatINR(liveVal.currentValueINR, true)}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {results.tasks.length > 0 ? (
            <div>
              <div className="global-search-group-title">Tasks</div>
              {results.tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  className="global-search-row"
                  onClick={() => go({ page: 'tasks', id: task.id })}
                >
                  <CheckSquare size={16} className="text-muted" />
                  <div style={{ minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 550, fontSize: '0.87rem' }}>
                      {task.title}
                    </div>
                    <div className="global-search-meta truncate">
                      {REMINDER_TYPE_LABELS[task.type]}
                      {task.dueDate ? ` · Due ${formatDate(task.dueDate)}` : ' · Anytime'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {results.documents.length > 0 ? (
            <div>
              <div className="global-search-group-title">Google Drive Documents</div>
              {results.documents.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  className="global-search-row"
                  onClick={() => go({ page: 'documents' })}
                >
                  <FolderLock size={16} className="text-muted" />
                  <div style={{ minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 550, fontSize: '0.87rem' }}>
                      {doc.title}
                    </div>
                    <div className="global-search-meta truncate">{doc.driveFolder}</div>
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {results.contacts.length > 0 ? (
            <div>
              <div className="global-search-group-title">Emergency Contacts</div>
              {results.contacts.map((contact) => (
                <button
                  key={contact.id}
                  type="button"
                  className="global-search-row"
                  onClick={() => go({ page: 'emergency' })}
                >
                  <Phone size={16} className="text-muted" />
                  <div style={{ minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 550, fontSize: '0.87rem' }}>
                      {contact.name}
                    </div>
                    <div className="global-search-meta truncate">
                      {contact.role} · {contact.organisation}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
