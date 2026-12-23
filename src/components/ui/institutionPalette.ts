export interface InstitutionBrandMeta {
  id: string;
  shortName: string;
  brandColor: string;
  softBg: string;
  borderColor: string;
  /** Rich dark jewel gradient tailored to this bank for Wallet-style bank passes. */
  passGradient: string;
  initials: string;
}

interface InstitutionPatternRule {
  id: string;
  shortName: string;
  patterns: RegExp[];
  brandColor: string;
  softBg: string;
  borderColor: string;
  passGradient?: string;
}

const FALLBACK_PALETTES = [
  {
    brand: '#0d9488',
    soft: '#f0fdfa',
    border: '#99f6e4',
    pass: 'linear-gradient(135deg, #0d9488 0%, #14b8a6 54%, #0ea5e9 100%)',
  },
  {
    brand: '#2563eb',
    soft: '#eff6ff',
    border: '#bfdbfe',
    pass: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 54%, #38bdf8 100%)',
  },
  {
    brand: '#6366f1',
    soft: '#eef2ff',
    border: '#c7d2fe',
    pass: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 56%, #a855f7 100%)',
  },
  {
    brand: '#d97706',
    soft: '#fffbeb',
    border: '#fde68a',
    pass: 'linear-gradient(135deg, #d97706 0%, #f59e0b 58%, #fb923c 100%)',
  },
  {
    brand: '#c0266a',
    soft: '#fdf2f8',
    border: '#fbcfe8',
    pass: 'linear-gradient(135deg, #db2777 0%, #ec4899 56%, #fb7185 100%)',
  },
  {
    brand: '#475569',
    soft: '#f1f5f9',
    border: '#cbd5e1',
    pass: 'linear-gradient(135deg, #475569 0%, #0284c7 56%, #14b8a6 100%)',
  },
] as const;

function deriveBankPassGradient(brandColor: string): string {
  return `linear-gradient(135deg, ${brandColor} 0%, #0ea5e9 100%)`;
}

const INSTITUTION_RULES: ReadonlyArray<InstitutionPatternRule> = [
  {
    id: 'sbi',
    shortName: 'SBI',
    patterns: [/\bsbi\b/i, /state\s+bank\s+of\s+india/i],
    brandColor: '#1c64b0',
    softBg: '#ebf4ff',
    borderColor: '#b7d7f7',
    passGradient: 'linear-gradient(135deg, #1d70c9 0%, #0ea5e9 58%, #06b6d4 100%)',
  },
  {
    id: 'hdfc',
    shortName: 'HDFC',
    patterns: [/\bhdfc\b/i],
    brandColor: '#004c8f',
    softBg: '#edf3fb',
    borderColor: '#b8d0ee',
    passGradient: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 54%, #38bdf8 100%)',
  },
  {
    id: 'icici',
    shortName: 'ICICI',
    patterns: [/\bicici\b/i],
    brandColor: '#c9530f',
    softBg: '#fff3eb',
    borderColor: '#fbd0b5',
    passGradient: 'linear-gradient(135deg, #ea580c 0%, #f97316 58%, #fbbf24 100%)',
  },
  {
    id: 'axis',
    shortName: 'Axis',
    patterns: [/\baxis\b/i],
    brandColor: '#97144d',
    softBg: '#fcedf4',
    borderColor: '#ebb7ce',
    passGradient: 'linear-gradient(135deg, #be185d 0%, #db2777 56%, #f43f5e 100%)',
  },
  {
    id: 'kotak',
    shortName: 'Kotak',
    patterns: [/\bkotak\b/i],
    brandColor: '#d11920',
    softBg: '#feeeee',
    borderColor: '#f8bdbd',
    passGradient: 'linear-gradient(135deg, #dc2626 0%, #ef4444 52%, #2563eb 100%)',
  },
  {
    id: 'lic',
    shortName: 'LIC HFL',
    patterns: [/\blic\b/i, /life\s+insurance\s+corp/i],
    brandColor: '#00529c',
    softBg: '#eef5fc',
    borderColor: '#bcd6f2',
  },
  {
    id: 'bob',
    shortName: 'BoB',
    patterns: [/bank\s+of\s+baroda/i, /\bbob\b/i, /\bbaroda\b/i],
    brandColor: '#d45113',
    softBg: '#fff3ec',
    borderColor: '#facdb5',
  },
  {
    id: 'pnb',
    shortName: 'PNB',
    patterns: [/\bpnb\b/i, /punjab\s+national/i],
    brandColor: '#a20e37',
    softBg: '#fdf0f3',
    borderColor: '#ecb9c7',
  },
  {
    id: 'bajaj',
    shortName: 'Bajaj',
    patterns: [/\bbajaj\b/i],
    brandColor: '#0072bc',
    softBg: '#edf6fc',
    borderColor: '#b7dbf4',
  },
  {
    id: 'idfc',
    shortName: 'IDFC',
    patterns: [/\bidfc\b/i],
    brandColor: '#9c1d26',
    softBg: '#fdefef',
    borderColor: '#ebb9bc',
  },
  {
    id: 'canara',
    shortName: 'Canara',
    patterns: [/\bcanara\b/i],
    brandColor: '#007bb8',
    softBg: '#ecf8fe',
    borderColor: '#b5e3f8',
  },
  {
    id: 'indusind',
    shortName: 'IndusInd',
    patterns: [/\bindusind\b/i],
    brandColor: '#8b1c31',
    softBg: '#fcf0f2',
    borderColor: '#e7bac3',
  },
  {
    id: 'tata',
    shortName: 'Tata',
    patterns: [/\btata\b/i],
    brandColor: '#1b4f9c',
    softBg: '#eef3fb',
    borderColor: '#bdd0ef',
  },
  {
    id: 'yes',
    shortName: 'Yes Bank',
    patterns: [/\byes\s*bank\b/i],
    brandColor: '#00509e',
    softBg: '#edf4fc',
    borderColor: '#bad3f2',
  },
  {
    id: 'union',
    shortName: 'Union',
    patterns: [/union\s+bank/i],
    brandColor: '#005ba9',
    softBg: '#edf5fc',
    borderColor: '#bad6f2',
  },
  {
    id: 'federal',
    shortName: 'Federal',
    patterns: [/\bfederal\b/i],
    brandColor: '#004a8f',
    softBg: '#eef4fb',
    borderColor: '#bcd1ee',
  },
  {
    id: 'hsbc',
    shortName: 'HSBC',
    patterns: [/\bhsbc\b/i],
    brandColor: '#db0011',
    softBg: '#feeeee',
    borderColor: '#f6b8bd',
  },
  {
    id: 'maxlife',
    shortName: 'Axis Max Life',
    patterns: [/max\s+life/i, /axis\s+max/i],
    brandColor: '#0b4a99',
    softBg: '#edf4fc',
    borderColor: '#bad3f2',
  },
  {
    id: 'adityabirla',
    shortName: 'ABSLI',
    patterns: [/aditya\s+birla/i, /\babsli\b/i, /sun\s+life/i],
    brandColor: '#b91c1c',
    softBg: '#fef2f2',
    borderColor: '#fecaca',
  },
  {
    id: 'pnbmetlife',
    shortName: 'PNB MetLife',
    patterns: [/metlife/i],
    brandColor: '#0072bc',
    softBg: '#edf6fc',
    borderColor: '#b7dbf4',
  },
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function getInstitutionInitials(name: string): string {
  const words = name
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'BK';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function resolveInstitutionBrand(name: string): InstitutionBrandMeta {
  const trimmed = name.trim();
  const initials = getInstitutionInitials(trimmed);
  if (trimmed) {
    const matched = INSTITUTION_RULES.find((rule) =>
      rule.patterns.some((pattern) => pattern.test(trimmed))
    );
    if (matched) {
      return {
        id: matched.id,
        shortName: matched.shortName,
        brandColor: matched.brandColor,
        softBg: matched.softBg,
        borderColor: matched.borderColor,
        passGradient: matched.passGradient ?? deriveBankPassGradient(matched.brandColor),
        initials,
      };
    }
  }

  const palette =
    FALLBACK_PALETTES[hashString(trimmed.toLowerCase()) % FALLBACK_PALETTES.length];
  return {
    id: 'custom',
    shortName: trimmed || 'Bank',
    brandColor: palette.brand,
    softBg: palette.soft,
    borderColor: palette.border,
    passGradient: palette.pass,
    initials,
  };
}
