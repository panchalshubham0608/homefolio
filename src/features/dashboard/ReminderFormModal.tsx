import { useState, type FormEvent } from 'react';
import { useHousehold } from '../../context/HouseholdContext';
import { REMINDER_RECURRENCE_LABELS, REMINDER_TYPE_LABELS } from '../../data/labels';
import type {
  LinkedEntityType,
  ReminderRecurrence,
  ReminderType,
} from '../../types/finance';
import { todayISO } from '../../utils/format';
import { isValidISODate } from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';

interface ReminderFormModalProps {
  open: boolean;
  onClose: () => void;
}

export function ReminderFormModal({ open, onClose }: ReminderFormModalProps) {
  const { workspace, addReminder } = useHousehold();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ReminderType>('record_review');
  const [dueDate, setDueDate] = useState(todayISO());
  const [recurrence, setRecurrence] = useState<ReminderRecurrence>('once');
  const [linkedRef, setLinkedRef] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Please enter a short reminder title.');
      return;
    }
    if (!isValidISODate(dueDate)) {
      setError('Please pick a valid due date.');
      return;
    }

    let linkedEntityType: LinkedEntityType | undefined;
    let linkedEntityId: string | undefined;
    if (linkedRef) {
      const [eType, eId] = linkedRef.split('::');
      linkedEntityType = eType as LinkedEntityType;
      linkedEntityId = eId;
    }

    addReminder({
      title: title.trim(),
      type,
      dueDate,
      recurrence,
      linkedEntityType,
      linkedEntityId,
      notes: notes.trim() || undefined,
    });
    setTitle('');
    setNotes('');
    setLinkedRef('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Reminder"
      subtitle="In-app checklist reminder — never initiates payments automatically"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="reminder-form">
            Save Reminder
          </Button>
        </>
      }
    >
      <form id="reminder-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <TextField
          id="rem-title"
          label="Title"
          required
          placeholder="e.g. Check HDFC top-up loan statement"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <div className="form-grid-2">
          <SelectField
            id="rem-type"
            label="Type"
            value={type}
            onChange={(e) => setType(e.target.value as ReminderType)}
          >
            {(Object.keys(REMINDER_TYPE_LABELS) as ReminderType[]).map((key) => (
              <option key={key} value={key}>
                {REMINDER_TYPE_LABELS[key]}
              </option>
            ))}
          </SelectField>

          <TextField
            id="rem-date"
            label="Due date"
            type="date"
            required
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>

        <SelectField
          id="rem-recurrence"
          label="Recurrence"
          value={recurrence}
          onChange={(e) => setRecurrence(e.target.value as ReminderRecurrence)}
        >
          {(Object.keys(REMINDER_RECURRENCE_LABELS) as ReminderRecurrence[]).map((key) => (
            <option key={key} value={key}>
              {REMINDER_RECURRENCE_LABELS[key]}
            </option>
          ))}
        </SelectField>

        <SelectField
          id="rem-link"
          label="Link to a record (optional)"
          value={linkedRef}
          onChange={(e) => setLinkedRef(e.target.value)}
        >
          <option value="">No linked record</option>
          {workspace.loans.length > 0 ? (
            <optgroup label="Loans">
              {workspace.loans.map((l) => (
                <option key={l.id} value={`loan::${l.id}`}>
                  {l.name}
                </option>
              ))}
            </optgroup>
          ) : null}
          {workspace.policies.length > 0 ? (
            <optgroup label="Insurance Policies">
              {workspace.policies.map((p) => (
                <option key={p.id} value={`insurance::${p.id}`}>
                  {p.policyName}
                </option>
              ))}
            </optgroup>
          ) : null}
          {workspace.investments.length > 0 ? (
            <optgroup label="Investments">
              {workspace.investments.map((i) => (
                <option key={i.id} value={`investment::${i.id}`}>
                  {i.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </SelectField>

        <TextAreaField
          id="rem-notes"
          label="Notes (optional)"
          placeholder="What to check or prepare before this date..."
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
