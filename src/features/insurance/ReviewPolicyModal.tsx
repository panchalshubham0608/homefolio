import { useState, type FormEvent } from 'react';
import { useHousehold } from '../../context/HouseholdContext';
import type { InsurancePolicy } from '../../types/finance';
import { Button } from '../../components/ui/Button';
import { TextAreaField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';

interface ReviewPolicyModalProps {
  open: boolean;
  onClose: () => void;
  policy: InsurancePolicy;
}

export function ReviewPolicyModal({ open, onClose, policy }: ReviewPolicyModalProps) {
  const { recordPolicyReview } = useHousehold();
  const [note, setNote] = useState('');
  const [clearFlag, setClearFlag] = useState(true);
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) {
      setError('Enter a brief summary of what you reviewed (e.g. nominees, expiry, claim steps).');
      return;
    }
    recordPolicyReview(policy.id, note, clearFlag);
    setNote('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Policy Review"
      subtitle={`${policy.policyName} · ${policy.provider}`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="policy-review-form">
            Save Review Note
          </Button>
        </>
      }
    >
      <form id="policy-review-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <TextAreaField
          id="rev-note"
          label="Review notes"
          required
          placeholder="e.g. Verified nominee details, linked loan balance vs reducing cover schedule, and confirmed latest PDF is in Google Drive."
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {policy.flaggedForReview ? (
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={clearFlag}
              onChange={(e) => setClearFlag(e.target.checked)}
            />
            <span>Clear “Needs review” flag after saving</span>
          </label>
        ) : null}
        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </Modal>
  );
}
