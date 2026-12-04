// PII masking helpers (PRD Section 9.1 & Secure Web Frontend Data Handling).
// Account numbers, policy numbers, folios, emails and phone numbers are masked
// by default in UI views and revealed only when explicitly requested by an
// authenticated household member.

export function maskIdentifier(value: string, visibleEnd = 4): string {
  const trimmed = value.trim();
  if (!trimmed) return 'Not set';
  if (trimmed.length <= visibleEnd) {
    return '••••';
  }
  const tail = trimmed.slice(-visibleEnd);
  return `•••• ${tail}`;
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '••••';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const visibleLocal = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visibleLocal}•••@${domain}`;
}

export function maskPhone(phone: string): string {
  const trimmed = phone.trim();
  if (!trimmed) return 'Not set';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  const tail = digits.slice(-4);
  if (trimmed.startsWith('+91')) {
    return `+91 •••••• ${tail}`;
  }
  return `•••••• ${tail}`;
}
