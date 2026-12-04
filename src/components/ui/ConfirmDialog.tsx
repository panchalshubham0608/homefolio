import { useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { TextField } from './Field';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  requireTypedText?: string;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  requireTypedText,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');

  const handleClose = () => {
    setTyped('');
    onClose();
  };

  const canSubmit = !requireTypedText || typed.trim() === requireTypedText;

  const handleConfirm = () => {
    if (!canSubmit) return;
    setTyped('');
    onConfirm();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={handleConfirm}
            disabled={!canSubmit}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="stack-md">
        <p className="text-secondary" style={{ fontSize: '0.9rem' }}>
          {description}
        </p>
        {requireTypedText ? (
          <TextField
            id="confirm-typed-input"
            label={`Type "${requireTypedText}" to confirm`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={requireTypedText}
            autoComplete="off"
          />
        ) : null}
      </div>
    </Modal>
  );
}
