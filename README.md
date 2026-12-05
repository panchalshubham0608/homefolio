# Homefolio — Private Family Finance Command Centre

**Homefolio** is a private, installable Progressive Web App (PWA) for households to maintain one calm, trusted, and end-to-end encrypted record of **loans, insurance policies, investments, supporting documents, reminders, and emergency instructions**—designed around Indian household finance (INR `₹`, lakh/crore grouping, and major Indian banks).

It is built to help partners quickly answer five essential questions at any time, including when one partner is unavailable:

1. **What do we owe?** — Active loans, EMIs, repayment accounts, and payoff progress.
2. **What protects us?** — Personal, employer, and loan-linked insurance policies, nominees, and claim contacts.
3. **What do we own?** — Consolidated investments across household members and asset classes.
4. **Where are the supporting documents?** — Sanction letters, policy PDFs, statements, and claim guides linked to their records.
5. **What should we review next?** — Upcoming EMIs, expiring policies, stale balances, and family reminders.

> **Important:** Homefolio is an information and record-keeping workspace. It does **not** execute payments or transactions, aggregate bank/demat accounts automatically, provide regulated financial advice, or replace official statements issued by banks, insurers, or investment providers.

---

## Product Principles

Grounded in the [Product Requirements Document](./family_finance_prd_v1.docx):

- **Family-first:** Plain-language views designed so either partner can locate any loan, policy, or claim instruction in under a minute.
- **Trust over automation:** Every manually maintained record surfaces its last-updated date, source, and staleness status clearly.
- **No false precision:** Projected loan estimates (`Est.`) and household early-closure goals are visibly distinguished from bank-verified statement balances and contractual schedules.
- **Simple by default:** Fast guided data entry, scannable mobile-first Bento cards, and minimal configuration.
- **Secure by design:** Zero-knowledge client-side encryption, household-scoped Firestore rules, masked sensitive identifiers, and zero offline caching of financial data.
- **Portable:** Full household JSON backups and spreadsheet-ready CSV exports at any time.

### Explicit Non-Goals (MVP)
- Automatic bank, lender, insurer, demat, or mutual-fund account aggregation.
- Executing payments, prepayments, investments, redemptions, or policy purchases.
- Live stock/NAV market price feeds or automated insurance adequacy ratings.
- Full expense tracking / monthly budgeting or unauthenticated public emergency links.

---

## Core Modules & Capabilities

| Module | What It Covers |
| --- | --- |
| **Overview** | At-a-glance household position keeping **Liabilities**, **Protection**, and **Assets** strictly separate (never mixing insurance sum assured with investment value), plus chronological reminders and freshness badges. |
| **Loans** | 4-step guided loan setup (`Basics`, `Details`, `EMI`, `Review`), color-coded Indian bank emblems, multi-member household ownership, full loan account confirmation (masked in lists with reveal & 1-tap copy), live reducing-balance **estimated current principal** (`Est.`) anchored to verified bank statements, prepayment/balance/rate-revision history timeline, visually distinct **Target Early Closure** goals, and a structured **Repayment Account** card (bank, holders, masked account number, IFSC, debit mode, and monthly funding cue). |
| **Insurance** | Personal life, health, employer-provided, accident/disability, loan-linked, vehicle, and home policies; separate display of employer benefits vs. personal policies; 12-month expiry alerts; missing nominee / claim-contact flags; and bidirectional links to loans. |
| **Investments** | Manual asset register across Mutual Funds, Stocks/ETFs, EPF/VPF, PPF, SSY, NPS, Fixed Deposits, and Gold/SGB; dated valuation snapshots; gain/loss computed only where both cost basis and current value exist. |
| **Documents** | Searchable household document catalog linked to loans, policies, and investments, with planned least-privilege Google Drive (`drive.file`) folder integration. |
| **Emergency View** | Authenticated, read-only family financial guide summarizing active loans, insurance & claim contacts, investment providers, document locations, and an owner-maintained *"What to do first"* note. |
| **Reminders & Settings** | In-app reminders (EMI due, premium due, expiry, renewal, maturity, record review), family member invitations (`Owner`, `Member`, `Viewer`), Household Vault security controls, and JSON/CSV export. |

---

## Access Model

| Role | Access Level |
| --- | --- |
| **Household Owner** | Full read/write access; initializes and rotates the Household Vault Passphrase; invites/removes members and manages household settings. |
| **Household Member** | Read/write access to shared loans, insurance, investments, documents, reminders, and contacts. |
| **Viewer** | Authenticated, strictly read-only access to household records and the Emergency View (ideal for trusted family contacts). |

---

## Security & Zero-Knowledge Architecture

Homefolio enforces defense-in-depth across the client, browser storage, and Cloud Firestore:

- **Zero-Knowledge Client-Side E2EE (`src/services/vaultCrypto.ts`)**:
  - Each household generates a random 256-bit **Data Encryption Key (DEK)** held strictly as a **non-extractable `CryptoKey`** in memory (never persisted to `localStorage`, `sessionStorage`, or IndexedDB).
  - Every financial document across all 8 subcollections (`loans`, `loanEvents`, `policies`, `investments`, `investmentSnapshots`, `documents`, `reminders`, `contacts`) plus the encrypted emergency note is encrypted client-side with **AES-256-GCM**, a fresh random 96-bit IV per write, and Additional Authenticated Data (`AAD`) bound to `householdId + collection + docId`.
  - Firestore stores only two AEAD-wrapped copies of the DEK: one under the **Household Vault Passphrase** (**PBKDF2-HMAC-SHA256**, 600,000 iterations, CSPRNG **Auto Suggest** password generator) and one under a one-time printable **Recovery Key** (`HFVK-XXXX-…`).
- **Synced Passkey Quick Unlock (`src/services/vaultPasskey.ts`)**:
  - Optional **WebAuthn PRF** passkey enrollment wraps the Household DEK via **HKDF-SHA256** and stores only the ciphertext wrapper on the user's private `users/{uid}` document, enabling instant Face ID / Touch ID unlock on PRF-capable browsers and synced keychains (with Vault Passphrase + Recovery Key as universal fallbacks).
- **Least-Privilege Firestore Rules (`firestore.rules`)**:
  - Enforces verified authentication and household membership (`ownerUids`, `writerUids`, `memberUids`) server-side on every read/write, with non-enumerable invite code lookups (`allow list: if false`).
- **No Offline Caching of Financial Data**:
  - Firestore runs with `memoryLocalCache()` (`src/services/firebase.ts`), and the app-shell service worker (`public/sw.js`) caches only static shell assets while explicitly excluding Firestore/Google API hosts and `no-store` responses.
- **Credential Hygiene**:
  - Account/policy identifiers are masked by default and revealable on demand; inputs warn against entering netbanking passwords, PINs, CVVs, or OTPs.

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.8, Vite 7, Lucide Icons
- **Styling:** Custom CSS token architecture (**Crisp Paper Bento** mobile-first responsive PWA)
- **Auth & Database:** Firebase Authentication (Google Sign-In) + Cloud Firestore (`memoryLocalCache`)
- **Cryptography:** Native Browser Web Crypto API (`AES-256-GCM`, `PBKDF2-SHA256`, `HKDF-SHA256`) + WebAuthn Level 3 (`prf`)
- **Hosting / CI:** GitHub Pages at `/homefolio/` via GitHub Actions

---

## Local Development

### Prerequisites
- Node.js **22+** and npm

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` and fill in your Firebase web app config:
```bash
cp .env.example .env.local
```

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

> **Local Demo Mode:** If `.env.local` is omitted, Homefolio boots cleanly with illustrative sample household data so you can preview the UI without a live Firebase project. Never commit `.env` or `.env.local`.

### 3. Deploy Firestore Security Rules
Publish [`firestore.rules`](./firestore.rules) to your Firebase project via the Firebase Console or CLI:
```bash
firebase deploy --only firestore:rules
```

### 4. Run locally
```bash
npm run dev
```
The app binds strictly to `127.0.0.1` and serves at `http://127.0.0.1:5173/homefolio/`.

### Scripts
- `npm run dev` — Start local Vite dev server (`127.0.0.1:5173/homefolio/`)
- `npm run build` — Type-check (`tsc -b`) and build production bundle into `dist/`
- `npm run lint` — Run ESLint across the codebase
- `npm run preview` — Preview the production build locally (`127.0.0.1:4173/homefolio/`)

---

## Deploying to GitHub Pages (`/homefolio/`)

The repository includes an automated workflow at [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) that lints, builds, and deploys `dist/` to GitHub Pages on every push to `main` (or manually via **Actions → Run workflow**).

### One-Time Setup Checklist
1. **GitHub Pages Source:** In **Repository Settings → Pages**, set **Source** to **GitHub Actions**.
2. **Firebase Environment Variables:** In **Repository Settings → Secrets and variables → Actions**, add the six `VITE_FIREBASE_*` keys (under either **Secrets** or **Variables**).
3. **Authorized Auth Domain:** In **Firebase Console → Authentication → Settings → Authorized domains**, add `<your-username>.github.io` so Google Sign-In popups succeed on GitHub Pages.

---

## Project Structure

```text
├── .github/workflows/deploy-pages.yml  # GitHub Pages CI/CD workflow
├── firestore.rules                     # Least-privilege household Firestore rules
├── public/
│   ├── icons/                          # PWA SVG & maskable app icons
│   ├── manifest.webmanifest            # Installable PWA manifest (/homefolio/)
│   ├── sw.js                           # Static app-shell-only service worker
│   └── .nojekyll                       # Disables Jekyll processing on GitHub Pages
└── src/
    ├── components/                     # Layout shell, UI primitives, InstitutionBadge, Vault widgets
    ├── config/                         # Environment-driven Firebase config loader
    ├── context/                        # HouseholdContext (Auth, E2EE vault lifecycle, live Firestore sync)
    ├── data/                           # Labels and illustrative demo seed data
    ├── features/
    │   ├── auth/                       # Sign-in, Onboarding, Zero-Knowledge Vault Gate
    │   ├── dashboard/                  # Household Overview & Reminders
    │   ├── loans/                      # Loans Hero, 4-step Wizard, Detail View, Repayment Account, Events
    │   ├── insurance/                  # Insurance register & policy details
    │   ├── investments/                # Investment register & valuation snapshots
    │   ├── documents/                  # Document catalog & record linking
    │   ├── emergency/                  # Authenticated read-only Emergency Guide
    │   └── settings/                   # Family sharing, contacts, E2EE vault, export & PWA install
    ├── services/                       # Firebase, Firestore E2EE sync, Web Crypto engine, WebAuthn PRF
    ├── styles/                         # Crisp Paper Bento design tokens & global styles
    ├── types/                          # Shared TypeScript domain models
    └── utils/                          # INR/date formatting, masking, validation, loan estimator, export
```

---

## Post-MVP Roadmap (from PRD)

- Least-privilege Google Drive (`drive.file`) document upload & sync per household folder
- Push/email reminders for upcoming EMIs, premiums, policy renewals, and stale-data checks
- Optional statement CSV/PDF import and mutual fund NAV lookup with explicit source timestamps
- Crisp Paper Bento visual polish across remaining modules (Overview, Insurance, Investments, Documents)
- Automated Firestore security-rules test suite in CI
