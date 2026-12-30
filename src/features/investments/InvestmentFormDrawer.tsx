import { useState, type FormEvent } from 'react';
import { Activity } from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  ASSET_CLASS_LABELS,
  CONTRIBUTION_FREQ_LABELS,
} from '../../data/labels';
import type {
  AssetClass,
  ContributionFrequency,
  Investment,
} from '../../types/finance';
import { todayISO } from '../../utils/format';
import {
  containsSensitiveCredentialHint,
  isValidISODate,
  isValidInterestRate,
  parsePositiveOrZero,
} from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';

interface InvestmentFormDrawerProps {
  open: boolean;
  onClose: () => void;
  editingInvestment?: Investment;
  onSaved?: (id: string) => void;
  onSwitchToStock?: () => void;
}

export function InvestmentFormDrawer({
  open,
  onClose,
  editingInvestment,
  onSaved,
  onSwitchToStock,
}: InvestmentFormDrawerProps) {
  const { workspace, createInvestment, updateInvestment } = useHousehold();
  const isEdit = Boolean(editingInvestment);

  const [name, setName] = useState(editingInvestment?.name ?? '');
  const [assetClass, setAssetClass] = useState<AssetClass>(
    editingInvestment?.assetClass ?? 'mutual_fund'
  );
  const [provider, setProvider] = useState(editingInvestment?.provider ?? '');
  const [accountFolio, setAccountFolio] = useState(
    editingInvestment?.accountFolio ?? ''
  );
  const [ownerLabelId, setOwnerLabelId] = useState(
    editingInvestment?.ownerLabelId ?? workspace.ownerLabels[0]?.id ?? ''
  );
  const [goalTag, setGoalTag] = useState(editingInvestment?.goalTag ?? '');
  const [investedAmount, setInvestedAmount] = useState(
    editingInvestment && editingInvestment.investedAmount !== null
      ? String(editingInvestment.investedAmount)
      : ''
  );
  const [currentValue, setCurrentValue] = useState(
    editingInvestment ? String(editingInvestment.currentValue) : ''
  );
  const [valuationDate, setValuationDate] = useState(
    editingInvestment?.valuationDate ?? todayISO()
  );
  const [valuationSource, setValuationSource] = useState(
    editingInvestment?.valuationSource ?? 'Manual statement check'
  );
  const [units, setUnits] = useState(
    editingInvestment?.units !== undefined ? String(editingInvestment.units) : ''
  );
  const [contributionFrequency, setContributionFrequency] =
    useState<ContributionFrequency>(
      editingInvestment?.contributionFrequency ?? 'none'
    );
  const [contributionAmount, setContributionAmount] = useState(
    editingInvestment?.contributionAmount !== undefined
      ? String(editingInvestment.contributionAmount)
      : ''
  );
  const [interestRate, setInterestRate] = useState(
    editingInvestment?.interestRate !== undefined
      ? String(editingInvestment.interestRate)
      : ''
  );
  const [maturityDate, setMaturityDate] = useState(
    editingInvestment?.maturityDate ?? ''
  );
  const [nomineeNotes, setNomineeNotes] = useState(
    editingInvestment?.nomineeNotes ?? ''
  );
  const [statementLocation, setStatementLocation] = useState(
    editingInvestment?.statementLocation ?? ''
  );
  const [notes, setNotes] = useState(editingInvestment?.notes ?? '');
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !provider.trim()) {
      setError('Instrument name and provider/platform are required.');
      return;
    }
    const currNum = parsePositiveOrZero(currentValue);
    if (currNum === null) {
      setError('Current recorded value must be 0 or greater.');
      return;
    }
    let invNum: number | null = null;
    if (investedAmount.trim() !== '') {
      const parsed = parsePositiveOrZero(investedAmount);
      if (parsed === null) {
        setError('Invested amount must be 0 or greater, or left blank.');
        return;
      }
      invNum = parsed;
    }
    if (!isValidISODate(valuationDate)) {
      setError('Enter a valid valuation date.');
      return;
    }
    let rateNum: number | undefined;
    if (interestRate.trim() !== '') {
      const r = Number(interestRate);
      if (!isValidInterestRate(r)) {
        setError('Interest rate must be between 0% and 60%.');
        return;
      }
      rateNum = r;
    }
    if (maturityDate && !isValidISODate(maturityDate)) {
      setError('Enter a valid maturity date.');
      return;
    }

    const unitsNum = units.trim() ? parsePositiveOrZero(units) ?? undefined : undefined;
    const contribNum =
      contributionFrequency !== 'none' && contributionAmount.trim()
        ? parsePositiveOrZero(contributionAmount) ?? undefined
        : undefined;

    const payload = {
      name: name.trim(),
      assetClass,
      provider: provider.trim(),
      accountFolio: accountFolio.trim(),
      ownerLabelId,
      goalTag: goalTag.trim() || undefined,
      investedAmount: invNum,
      currentValue: currNum,
      valuationDate,
      valuationSource: valuationSource.trim() || 'Manual entry',
      units: unitsNum,
      contributionFrequency,
      contributionAmount: contribNum,
      interestRate: rateNum,
      maturityDate: maturityDate || undefined,
      nomineeNotes: nomineeNotes.trim() || undefined,
      statementLocation: statementLocation.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    if (editingInvestment) {
      updateInvestment(editingInvestment.id, payload);
      onSaved?.(editingInvestment.id);
    } else {
      const created = createInvestment(payload);
      onSaved?.(created.id);
    }
    onClose();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Investment' : 'Add Investment'}
      subtitle="Manual register — values represent dated snapshots, not live prices"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="investment-form">
            {isEdit ? 'Save Changes' : 'Add Holding'}
          </Button>
        </>
      }
    >
      <form id="investment-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        {!isEdit && onSwitchToStock ? (
          <div
            className="flex-between flex-wrap"
            style={{
              gap: 8,
              padding: '10px 12px',
              borderRadius: 12,
              background: '#f0fdfa',
              border: '1px solid #99f6e4',
              fontSize: '0.8rem',
              color: '#0f766e',
            }}
          >
            <span className="flex-row" style={{ gap: 6 }}>
              <Activity size={14} />
              Adding an NSE/BSE or US stock with live prices?
            </span>
            <Button
              variant="soft"
              size="sm"
              type="button"
              onClick={onSwitchToStock}
            >
              Add live stock →
            </Button>
          </div>
        ) : null}

        <TextField
          id="inv-name"
          label="Instrument / holding name"
          required
          placeholder="e.g. UTI Nifty 50 Index Fund — Direct Growth"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <div className="form-grid-2">
          <SelectField
            id="inv-class"
            label="Asset class"
            value={assetClass}
            onChange={(e) => setAssetClass(e.target.value as AssetClass)}
          >
            {(Object.keys(ASSET_CLASS_LABELS) as AssetClass[]).map((key) => (
              <option key={key} value={key}>
                {ASSET_CLASS_LABELS[key]}
              </option>
            ))}
          </SelectField>
          <TextField
            id="inv-provider"
            label="Provider / platform"
            required
            placeholder="e.g. Zerodha Coin, EPFO, SBI"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <TextField
            id="inv-folio"
            label="Folio / account ref (masked)"
            placeholder="e.g. 50928174637712"
            value={accountFolio}
            onChange={(e) => setAccountFolio(e.target.value)}
          />
          <SelectField
            id="inv-owner"
            label="Owner label"
            value={ownerLabelId}
            onChange={(e) => setOwnerLabelId(e.target.value)}
          >
            {workspace.ownerLabels.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.relationship})
              </option>
            ))}
          </SelectField>
        </div>

        <TextField
          id="inv-goal"
          label="Goal tag (optional)"
          placeholder="e.g. Retirement, Child Education, Emergency Fund"
          value={goalTag}
          onChange={(e) => setGoalTag(e.target.value)}
        />

        <div className="form-grid-2">
          <TextField
            id="inv-current"
            label="Recorded current value (INR)"
            type="number"
            min={0}
            required
            value={currentValue}
            onChange={(e) => setCurrentValue(e.target.value)}
          />
          <TextField
            id="inv-cost"
            label="Invested / cost basis (optional)"
            type="number"
            min={0}
            placeholder="Leave blank if unknown"
            value={investedAmount}
            onChange={(e) => setInvestedAmount(e.target.value)}
            help="Gain/loss is only computed when cost basis is recorded."
          />
        </div>

        <div className="form-grid-2">
          <TextField
            id="inv-val-date"
            label="Valuation date"
            type="date"
            required
            value={valuationDate}
            onChange={(e) => setValuationDate(e.target.value)}
          />
          <TextField
            id="inv-source"
            label="Valuation source"
            placeholder="e.g. MFCentral CAS PDF"
            value={valuationSource}
            onChange={(e) => setValuationSource(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <SelectField
            id="inv-contrib-freq"
            label="Contribution / SIP frequency"
            value={contributionFrequency}
            onChange={(e) =>
              setContributionFrequency(e.target.value as ContributionFrequency)
            }
          >
            {(Object.keys(CONTRIBUTION_FREQ_LABELS) as ContributionFrequency[]).map(
              (key) => (
                <option key={key} value={key}>
                  {CONTRIBUTION_FREQ_LABELS[key]}
                </option>
              )
            )}
          </SelectField>
          {contributionFrequency !== 'none' ? (
            <TextField
              id="inv-contrib-amt"
              label="Contribution amount (INR)"
              type="number"
              min={0}
              placeholder="25000"
              value={contributionAmount}
              onChange={(e) => setContributionAmount(e.target.value)}
            />
          ) : (
            <TextField
              id="inv-units"
              label="Units / grams / shares (optional)"
              type="number"
              step="any"
              min={0}
              value={units}
              onChange={(e) => setUnits(e.target.value)}
            />
          )}
        </div>

        <div className="form-grid-2">
          <TextField
            id="inv-rate"
            label="Interest rate % (fixed income)"
            type="number"
            step="0.05"
            min={0}
            max={60}
            placeholder="e.g. 7.1"
            value={interestRate}
            onChange={(e) => setInterestRate(e.target.value)}
          />
          <TextField
            id="inv-maturity"
            label="Maturity date (optional)"
            type="date"
            value={maturityDate}
            onChange={(e) => setMaturityDate(e.target.value)}
          />
        </div>

        <TextField
          id="inv-nominee"
          label="Nominee / beneficiary notes"
          placeholder="e.g. Priya Mehta (100% — verified via MFCentral)"
          value={nomineeNotes}
          onChange={(e) => setNomineeNotes(e.target.value)}
        />

        <TextField
          id="inv-stmt-loc"
          label="Where official statements can be obtained"
          placeholder="e.g. Request monthly CAS from MFCentral / CAMS"
          value={statementLocation}
          onChange={(e) => setStatementLocation(e.target.value)}
          help="Shown in the Emergency Guide so family knows how to fetch statements."
        />

        <TextAreaField
          id="inv-notes"
          label="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          warning={
            containsSensitiveCredentialHint(notes)
              ? 'Never store broker passwords, TPINs, or OTPs here.'
              : undefined
          }
        />

        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </Drawer>
  );
}
