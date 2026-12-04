import { useState, type FormEvent } from 'react';
import { useHousehold } from '../../context/HouseholdContext';
import type { EmergencyContact } from '../../types/finance';
import { isValidEmail, isValidPhone } from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';

interface ContactFormModalProps {
  open: boolean;
  onClose: () => void;
  editing?: EmergencyContact;
}

export function ContactFormModal({ open, onClose, editing }: ContactFormModalProps) {
  const { addContact, updateContact } = useHousehold();
  const [name, setName] = useState(editing?.name ?? '');
  const [organisation, setOrganisation] = useState(editing?.organisation ?? '');
  const [role, setRole] = useState(editing?.role ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [priority, setPriority] = useState<'primary' | 'secondary'>(
    editing?.priority ?? 'primary'
  );
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !organisation.trim() || !role.trim()) {
      setError('Name, organisation, and role are required.');
      return;
    }
    if (!isValidPhone(phone)) {
      setError('Enter a valid phone or helpline number.');
      return;
    }
    if (email.trim() && !isValidEmail(email)) {
      setError('Enter a valid email address or leave blank.');
      return;
    }
    const payload = {
      name: name.trim(),
      organisation: organisation.trim(),
      role: role.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      priority,
      notes: notes.trim() || undefined,
    };
    if (editing) {
      updateContact(editing.id, payload);
    } else {
      addContact(payload);
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Emergency Contact' : 'Add Emergency Contact'}
      subtitle="Displayed on the read-only Emergency Guide"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="contact-form">
            {editing ? 'Save Changes' : 'Add Contact'}
          </Button>
        </>
      }
    >
      <form id="contact-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <TextField
          id="con-name"
          label="Contact name / desk"
          required
          placeholder="e.g. Vikram Desai, CA"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          id="con-org"
          label="Organisation"
          required
          placeholder="e.g. Desai & Associates"
          value={organisation}
          onChange={(e) => setOrganisation(e.target.value)}
        />
        <div className="form-grid-2">
          <TextField
            id="con-role"
            label="Role"
            required
            placeholder="e.g. Tax Advisor, Bank RM, HR"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
          <SelectField
            id="con-priority"
            label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as 'primary' | 'secondary')}
          >
            <option value="primary">Primary</option>
            <option value="secondary">Secondary</option>
          </SelectField>
        </div>
        <div className="form-grid-2">
          <TextField
            id="con-phone"
            label="Phone / helpline"
            required
            placeholder="+91 98450 21904"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <TextField
            id="con-email"
            label="Email (optional)"
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <TextAreaField
          id="con-notes"
          label="Notes (optional)"
          placeholder="When to call this contact and what they hold..."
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
