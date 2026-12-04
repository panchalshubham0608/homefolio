import type { HouseholdWorkspaceState } from '../types/finance';
import { escapeCsvCell } from './validation';
import { todayISO } from './format';

function triggerFileDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportHouseholdJson(state: HouseholdWorkspaceState): void {
  // Strip ephemeral blob preview URLs before exporting
  const sanitizedDocs = state.documents.map((doc) => {
    const { localPreviewUrl: _unused, ...rest } = doc;
    void _unused;
    return rest;
  });

  const payload = {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    notice:
      'Manually maintained household financial backup exported from Homefolio. Contains sensitive personal data — store securely.',
    data: {
      ...state,
      documents: sanitizedDocs,
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const slug = state.household.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'household';
  triggerFileDownload(blob, `homefolio-${slug}-backup-${todayISO()}.json`);
}

export function exportSummaryCsv(state: HouseholdWorkspaceState): void {
  const ownerMap = new Map(state.ownerLabels.map((o) => [o.id, o.name]));
  const rows: string[] = [];

  rows.push(
    [
      'Section',
      'Name / Title',
      'Provider / Lender',
      'Category / Type',
      'Owner',
      'Primary Value (INR)',
      'Secondary Value (INR)',
      'Key Date',
      'Status',
      'Notes',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const loan of state.loans) {
    rows.push(
      [
        'Loan',
        loan.name,
        loan.lender,
        loan.type,
        ownerMap.get(loan.ownerLabelId) ?? '',
        loan.outstandingPrincipal,
        loan.emi,
        loan.lastBalanceUpdateDate,
        loan.status,
        `Contractual end: ${loan.contractualEndDate}${loan.targetClosureDate ? ` | Goal: ${loan.targetClosureDate}` : ''}`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const policy of state.policies) {
    rows.push(
      [
        policy.isEmployerProvided ? 'Insurance (Employer)' : 'Insurance (Personal)',
        policy.policyName,
        policy.provider,
        policy.type,
        ownerMap.get(policy.ownerLabelId) ?? '',
        policy.sumAssured,
        policy.premium,
        policy.expiryDate,
        policy.status,
        `Nominees: ${policy.nominees.join('; ') || 'None recorded'}`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const inv of state.investments) {
    rows.push(
      [
        'Investment',
        inv.name,
        inv.provider,
        inv.assetClass,
        ownerMap.get(inv.ownerLabelId) ?? '',
        inv.currentValue,
        inv.investedAmount ?? '',
        inv.valuationDate,
        inv.status,
        `Goal: ${inv.goalTag ?? 'Unassigned'}`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const blob = new Blob([rows.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const slug = state.household.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'household';
  triggerFileDownload(blob, `homefolio-${slug}-summary-${todayISO()}.csv`);
}
