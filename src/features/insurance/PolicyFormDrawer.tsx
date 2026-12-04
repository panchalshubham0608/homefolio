import { useState, type FormEvent } from 'react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  INSURANCE_TYPE_LABELS,
  PREMIUM_FREQUENCY_LABELS,
} from '../../data/labels';
import type {
  InsurancePolicy,
  InsuranceType,
  PolicyContact,
  PremiumFrequency,
} from '../../types/finance';
import { todayISO } from '../../utils/format';
import {
  containsSensitiveCredentialHint,
  isValidISODate,
  parsePositiveOrZero,
  splitCommaList,
} from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';

interface PolicyFormDrawerProps {
  open: boolean;
  onClose: () => void;
  editingPolicy?: InsurancePolicy;
  onSaved?: (id: string) => void;
}

export function PolicyFormDrawer({
  open,
  onClose,
  editingPolicy,
  onSaved,
}: PolicyFormDrawerProps) {
  const { workspace, createPolicy, updatePolicy } = useHousehold();
  const isEdit = Boolean(editingPolicy);

  const [policyName, setPolicyName] = useState(editingPolicy?.policyName ?? '');
  const [provider, setProvider] = useState(editingPolicy?.provider ?? '');
  const [type, setType] = useState<InsuranceType>(editingPolicy?.type ?? 'life');
  const [isEmployerProvided, setIsEmployerProvided] = useState(
    editingPolicy?.isEmployerProvided ?? false
  );
  const [employerName, setEmployerName] = useState(editingPolicy?.employerName ?? '');
  const [policyNumber, setPolicyNumber] = useState(editingPolicy?.policyNumber ?? '');
  const [ownerLabelId, setOwnerLabelId] = useState(
    editingPolicy?.ownerLabelId ?? workspace.ownerLabels[0]?.id ?? ''
  );
  const [insuredRaw, setInsuredRaw] = useState(
    editingPolicy?.insuredPeople.join(', ') ?? ''
  );
  const [nomineesRaw, setNomineesRaw] = useState(
    editingPolicy?.nominees.join(', ') ?? ''
  );
  const [sumAssured, setSumAssured] = useState(
    editingPolicy ? String(editingPolicy.sumAssured) : ''
  );
  const [sumAssuredNote, setSumAssuredNote] = useState(
    editingPolicy?.sumAssuredNote ?? ''
  );
  const [isAcceleratedBenefit, setIsAcceleratedBenefit] = useState(
    editingPolicy?.isAcceleratedBenefit ?? false
  );
  const [premium, setPremium] = useState(
    editingPolicy ? String(editingPolicy.premium) : '0'
  );
  const [frequency, setFrequency] = useState<PremiumFrequency>(
    editingPolicy?.frequency ?? 'annual'
  );
  const [premiumDueDate, setPremiumDueDate] = useState(
    editingPolicy?.premiumDueDate ?? ''
  );
  const [startDate, setStartDate] = useState(editingPolicy?.startDate ?? todayISO());
  const [expiryDate, setExpiryDate] = useState(editingPolicy?.expiryDate ?? '');
  const [linkedLoanIds, setLinkedLoanIds] = useState<string[]>(
    editingPolicy?.linkedLoanIds ?? []
  );
  const [assignmentNotes, setAssignmentNotes] = useState(
    editingPolicy?.assignmentNotes ?? ''
  );
  const [highlightsRaw, setHighlightsRaw] = useState(
    editingPolicy?.coverageHighlights.join('\n') ?? ''
  );
  const [exclusionsAndWaiting, setExclusionsAndWaiting] = useState(
    editingPolicy?.exclusionsAndWaiting ?? ''
  );
  const [claimInstructions, setClaimInstructions] = useState(
    editingPolicy?.claimInstructions ?? ''
  );
  const firstContact = editingPolicy?.claimContacts[0];
  const [contactLabel, setContactLabel] = useState(firstContact?.label ?? '');
  const [contactPhone, setContactPhone] = useState(firstContact?.phone ?? '');
  const [contactEmail, setContactEmail] = useState(firstContact?.email ?? '');
  const [error, setError] = useState('');

  const toggleLoan = (id: string) => {
    setLinkedLoanIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!policyName.trim() || !provider.trim()) {
      setError('Policy name and insurer/provider are required.');
      return;
    }
    const sumNum = parsePositiveOrZero(sumAssured);
    const premNum = parsePositiveOrZero(premium);
    if (sumNum === null) {
      setError('Sum assured must be 0 or greater.');
      return;
    }
    if (premNum === null) {
      setError('Premium must be 0 or greater.');
      return;
    }
    if (!isValidISODate(startDate) || !isValidISODate(expiryDate)) {
      setError('Start date and expiry/maturity date are required.');
      return;
    }

    const contacts: PolicyContact[] = [];
    if (contactLabel.trim() || contactPhone.trim() || contactEmail.trim()) {
      contacts.push({
        label: contactLabel.trim() || `${provider.trim()} Claims`,
        phone: contactPhone.trim() || undefined,
        email: contactEmail.trim() || undefined,
      });
    }
    if (editingPolicy && editingPolicy.claimContacts.length > 1) {
      contacts.push(...editingPolicy.claimContacts.slice(1));
    }

    const payload = {
      provider: provider.trim(),
      policyName: policyName.trim(),
      type: isEmployerProvided && type === 'life' ? 'employer_group' : type,
      isEmployerProvided,
      employerName: isEmployerProvided ? employerName.trim() || undefined : undefined,
      policyNumber: policyNumber.trim(),
      ownerLabelId,
      insuredPeople: splitCommaList(insuredRaw),
      nominees: splitCommaList(nomineesRaw),
      sumAssured: sumNum,
      sumAssuredNote: sumAssuredNote.trim() || undefined,
      isAcceleratedBenefit,
      premium: premNum,
      frequency,
      premiumDueDate: premiumDueDate && isValidISODate(premiumDueDate) ? premiumDueDate : undefined,
      startDate,
      expiryDate,
      linkedLoanIds,
      assignmentNotes: assignmentNotes.trim() || undefined,
      claimInstructions: claimInstructions.trim() || undefined,
      coverageHighlights: highlightsRaw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      exclusionsAndWaiting: exclusionsAndWaiting.trim() || undefined,
      claimContacts: contacts,
      lastReviewedDate: editingPolicy?.lastReviewedDate ?? todayISO(),
    };

    if (editingPolicy) {
      updatePolicy(editingPolicy.id, payload);
      onSaved?.(editingPolicy.id);
    } else {
      const created = createPolicy(payload);
      onSaved?.(created.id);
    }
    onClose();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Insurance Policy' : 'Add Insurance Policy'}
      subtitle="Policy numbers are masked by default in list views"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="policy-form">
            {isEdit ? 'Save Changes' : 'Create Policy'}
          </Button>
        </>
      }
    >
      <form id="policy-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <TextField
          id="pol-name"
          label="Policy name"
          required
          placeholder="e.g. RiNn Raksha — Home Loan Cover"
          value={policyName}
          onChange={(e) => setPolicyName(e.target.value)}
        />

        <div className="form-grid-2">
          <TextField
            id="pol-provider"
            label="Insurer / provider"
            required
            placeholder="e.g. SBI Life Insurance"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
          />
          <SelectField
            id="pol-type"
            label="Policy type"
            value={type}
            onChange={(e) => {
              const val = e.target.value as InsuranceType;
              setType(val);
              if (val === 'employer_group') {
                setIsEmployerProvided(true);
                setFrequency('employer_paid');
              }
            }}
          >
            {(Object.keys(INSURANCE_TYPE_LABELS) as InsuranceType[]).map((key) => (
              <option key={key} value={key}>
                {INSURANCE_TYPE_LABELS[key]}
              </option>
            ))}
          </SelectField>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={isEmployerProvided}
            onChange={(e) => setIsEmployerProvided(e.target.checked)}
          />
          <span>
            <strong>Employer-provided / group benefit</strong> (displayed separately from
            individually purchased policies)
          </span>
        </label>

        {isEmployerProvided ? (
          <TextField
            id="pol-employer"
            label="Employer / organisation name"
            placeholder="e.g. Northstar Systems India Pvt. Ltd."
            value={employerName}
            onChange={(e) => setEmployerName(e.target.value)}
          />
        ) : null}

        <div className="form-grid-2">
          <TextField
            id="pol-number"
            label="Policy number (masked in lists)"
            placeholder="e.g. 700001829034"
            value={policyNumber}
            onChange={(e) => setPolicyNumber(e.target.value)}
          />
          <SelectField
            id="pol-owner"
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
          id="pol-insured"
          label="Insured person(s) (comma-separated)"
          placeholder="e.g. Arjun Mehta, Priya Mehta, Kavya Mehta"
          value={insuredRaw}
          onChange={(e) => setInsuredRaw(e.target.value)}
        />

        <TextField
          id="pol-nominees"
          label="Nominee(s) & share (comma-separated)"
          placeholder="e.g. Priya Mehta (Spouse — 100%)"
          value={nomineesRaw}
          onChange={(e) => setNomineesRaw(e.target.value)}
          help="Leaving blank triggers a helpful Missing Nominee alert."
        />

        <div className="form-grid-2">
          <TextField
            id="pol-sum"
            label="Sum assured / cover limit (INR)"
            type="number"
            min={0}
            required
            placeholder="20000000"
            value={sumAssured}
            onChange={(e) => setSumAssured(e.target.value)}
          />
          <TextField
            id="pol-sum-note"
            label="Sum assured schedule note"
            placeholder="e.g. Reducing cover; see PDF table"
            value={sumAssuredNote}
            onChange={(e) => setSumAssuredNote(e.target.value)}
          />
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={isAcceleratedBenefit}
            onChange={(e) => setIsAcceleratedBenefit(e.target.checked)}
          />
          <span>
            Includes <strong>accelerated benefit / rider</strong> (not additive to base
            sum assured)
          </span>
        </label>

        <div className="form-grid-2">
          <TextField
            id="pol-premium"
            label="Premium amount (INR)"
            type="number"
            min={0}
            value={premium}
            onChange={(e) => setPremium(e.target.value)}
          />
          <SelectField
            id="pol-freq"
            label="Premium frequency"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as PremiumFrequency)}
          >
            {(Object.keys(PREMIUM_FREQUENCY_LABELS) as PremiumFrequency[]).map((key) => (
              <option key={key} value={key}>
                {PREMIUM_FREQUENCY_LABELS[key]}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="form-grid-2">
          <TextField
            id="pol-start"
            label="Start date"
            type="date"
            required
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <TextField
            id="pol-expiry"
            label="Expiry / maturity date"
            type="date"
            required
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
          />
        </div>

        <TextField
          id="pol-due"
          label="Next premium due date (optional)"
          type="date"
          value={premiumDueDate}
          onChange={(e) => setPremiumDueDate(e.target.value)}
        />

        {workspace.loans.length > 0 ? (
          <div className="field">
            <span className="field-label">Linked loan(s)</span>
            <div className="multi-pick-list">
              {workspace.loans.map((loan) => (
                <label key={loan.id} className="multi-pick-item">
                  <input
                    type="checkbox"
                    checked={linkedLoanIds.includes(loan.id)}
                    onChange={() => toggleLoan(loan.id)}
                  />
                  <span className="truncate">
                    {loan.name} <span className="text-muted">({loan.lender})</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        <TextAreaField
          id="pol-highlights"
          label="Coverage highlights (one per line)"
          placeholder="No room-rent sub-limit&#10;Pre-hospitalisation 60 days"
          value={highlightsRaw}
          onChange={(e) => setHighlightsRaw(e.target.value)}
        />

        <TextAreaField
          id="pol-exclusions"
          label="Exclusions, waiting periods & key conditions"
          placeholder="e.g. Initial 3-year PED waiting period..."
          value={exclusionsAndWaiting}
          onChange={(e) => setExclusionsAndWaiting(e.target.value)}
        />

        <TextField
          id="pol-assignment"
          label="Assignment / beneficiary notes (optional)"
          placeholder="e.g. Assigned to SBI RACPC or MWP Act endorsed"
          value={assignmentNotes}
          onChange={(e) => setAssignmentNotes(e.target.value)}
        />

        <TextAreaField
          id="pol-claims"
          label="Claim instructions"
          placeholder="Step-by-step guidance for family if a claim is needed..."
          value={claimInstructions}
          onChange={(e) => setClaimInstructions(e.target.value)}
          warning={
            containsSensitiveCredentialHint(claimInstructions)
              ? 'Never store portal passwords or OTPs here.'
              : undefined
          }
        />

        <div className="form-grid-2">
          <TextField
            id="pol-contact-label"
            label="Primary claim contact label"
            placeholder="e.g. 24x7 Claims Desk / Agent"
            value={contactLabel}
            onChange={(e) => setContactLabel(e.target.value)}
          />
          <TextField
            id="pol-contact-phone"
            label="Claims phone / toll-free"
            placeholder="e.g. 1800-267-9090"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
          />
        </div>

        <TextField
          id="pol-contact-email"
          label="Claims email (optional)"
          type="email"
          placeholder="claims@insurer.com"
          value={contactEmail}
          onChange={(e) => setContactEmail(e.target.value)}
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
