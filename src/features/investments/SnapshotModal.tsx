import { useState, type FormEvent } from 'react';
import { useHousehold } from '../../context/HouseholdContext';
import type { Investment } from '../../types/finance';
import { formatINR, todayISO } from '../../utils/format';
import { isValidISODate, parsePositiveOrZero } from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { TextAreaField, TextField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';

interface SnapshotModalProps {
  open: boolean;
  onClose: () => void;
  investment: Investment;
}

export function SnapshotModal({ open, onClose, investment }: SnapshotModalProps) {
  const { addInvestmentSnapshot } = useHousehold();
  const [date, setDate] = useState(todayISO());
  const [currentValue, setCurrentValue] = useState(String(investment.currentValue));
  const [investedAmount, setInvestedAmount] = useState(
    investment.investedAmount !== null ? String(investment.investedAmount) : ''
  );
  const [units, setUnits] = useState(
    investment.units !== undefined ? String(investment.units) : ''
  );
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidISODate(date)) {
      setError('Enter a valid valuation date.');
      return;
    }
    const currNum = parsePositiveOrZero(currentValue);
    if (currNum === null) {
      setError('Current value must be 0 or greater.');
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
    let unitsNum: number | undefined;
    if (units.trim() !== '') {
      const parsed = parsePositiveOrZero(units);
      if (parsed === null) {
        setError('Units / quantity must be 0 or greater.');
        return;
      }
      unitsNum = parsed;
    }
    if (!source.trim()) {
      setError('Provide the valuation source (e.g. "CAS PDF", "EPFO passbook", "Broker app").');
      return;
    }

    addInvestmentSnapshot({
      investmentId: investment.id,
      date,
      investedAmount: invNum,
      currentValue: currNum,
      units: unitsNum,
      source: source.trim(),
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Valuation Snapshot"
      subtitle={`${investment.name} · Previous: ${formatINR(investment.currentValue)}`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="snapshot-form">
            Save Snapshot
          </Button>
        </>
      }
    >
      <form id="snapshot-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <TextField
          id="snap-date"
          label="Valuation date"
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />

        <div className="form-grid-2">
          <TextField
            id="snap-current"
            label="Recorded value (INR)"
            type="number"
            min={0}
            required
            value={currentValue}
            onChange={(e) => setCurrentValue(e.target.value)}
          />
          <TextField
            id="snap-invested"
            label="Invested cost basis (optional)"
            type="number"
            min={0}
            placeholder="Leave blank if unknown"
            value={investedAmount}
            onChange={(e) => setInvestedAmount(e.target.value)}
          />
        </div>

        <TextField
          id="snap-units"
          label="Units / grams / shares (optional)"
          type="number"
          step="any"
          min={0}
          value={units}
          onChange={(e) => setUnits(e.target.value)}
        />

        <TextField
          id="snap-source"
          label="Source statement / reference"
          required
          placeholder="e.g. CAMS CAS PDF — Dec 2026"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />

        <TextAreaField
          id="snap-notes"
          label="Notes (optional)"
          placeholder="e.g. Includes FY26 EPF interest credit"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </Modal>
  );
}
