# Scrim

> **See what's hidden before you share.**  
> A zero-backend, browser-only document privacy workspace for redacting sensitive customer and infrastructure identifiers before pasting escalation threads or logs into ticketing systems and vendor channels.

---

## Overview

Support engineers and operational leads paste customer escalation threads, server logs, and diagnostic exports into shared vendor tools, ticketing systems, and generative AI interfaces every day. "Scrim" enables instant, deterministic redaction of sensitive identifiers with linked side-by-side inspection—running entirely within the local browser tab.

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ ▬ Scrim                       Load sample  Another sample  Open file…  Clear   ● [◐ ☼ ☾] │
│   See what's hidden before you share.                                                     │
├───────────────────┬──────────────────────────────────┬───┬───────────────────────────────┤
│ MODE              │ 01 Original  ticket-48213.txt    │   │ 02 Sanitized  Pseudonym  [⬇]  │
│ [Full|Partial|Pse]│                                  │   │                               │
│ DETECTIONS        │ From: <riya.kapoor@northwind…> ──●───●── From: <EMAIL_01>           │
│ ■ Email      4 ▬▬ │ Card used was 4111 1111 1111 1111│   │ Card used was CARD_01         │
│ ■ Phone      3 ▬  │                                  │   │                               │
│ 18 replaced  Kept │                                  │   │                               │
│ ON-DEVICE CHECK   │                                  │   │                               │
├───────────────────┴──────────────────────────────────┴───┴───────────────────────────────┤
│ Email · 1 of 4 · match 1 of 18 → EMAIL_01                       J K next, previous  Esc  │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## Key Features

1. **Deterministic Multi-Entity Detection**:
   - **Email Addresses**: RFC-compliant local@domain validation with 2–24 letter TLDs.
   - **Phone Numbers**: India mobile (`+91`, `91`, or `0` prefix with 10 digits starting 6–9) and International formats (`+` with 8–15 digits).
   - **IP Addresses**: Strict IPv4 (0–255 octets, no leading zeros) and IPv6 (canonicalized hostname matching).
   - **Indian PAN**: 10-character uppercase checking 4th-character holder entity types (`P`, `C`, `H`, `F`, `A`, `T`, `B`, `L`, `J`, `G`).
   - **Indian Aadhaar**: 12 digits starting 2–9 with full **Verhoeff checksum validation**.
   - **Payment Cards**: 13–19 digits with **Luhn checksum verification** and major issuer prefix matching (Visa, Mastercard, Amex, Diners, JCB, Discover, RuPay).
2. **Three Redaction Modes**:
   - **Full mask**: Replaces sensitive spans with `[REDACTED]`.
   - **Partial mask**: Preserves non-sensitive context for triage without leakage (e.g. `r*****@northwind.example`, `+91 XXXXX X1736`, `203.0.x.x`, `XXXX XXXX XXXX 1111`).
   - **Pseudonym**: Numbered, document-scoped aliases (`EMAIL_01`, `CARD_01`, `IP_01`) that maintain entity relationships across the document.
3. **Linked Review (Centerpiece)**:
   - Selecting any highlight in the Original pane centers and highlights the replacement in the Sanitized pane, and vice versa.
   - Roving tabindex keyboard navigation (`J`/`K` for next/previous, `Home`/`End`, `Esc`, `E`).
4. **Kept Candidate Inspection**:
   - Numbers that resemble cards or Aadhaar but fail mathematical checksums (e.g. internal ticket references, invoice IDs) are left unredacted and can be inspected via the dashed **Kept** toggle with exact failure explanations.
5. **CSV Byte-Level Preservation**:
   - Processes raw text without parsing. Doubled quotes, line breaks inside fields, headers, and column structures survive byte-for-byte. Verified with an RFC 4180 conformance test suite.
6. **Zero Runtime Dependencies**:
   - The shipped production bundle has 0 runtime dependencies. Pure Vanilla DOM and TypeScript.

---

## Strict Privacy Model & Security Invariants

- **Zero Document Network Traffic**:
  - The app's Content Security Policy forbids outbound network connections:
    ```http
    default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; worker-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none';
    ```
  - `connect-src 'none'` makes `fetch()`, `XMLHttpRequest`, `WebSocket`, `EventSource`, and `navigator.sendBeacon()` impossible in the browser.
- **No Backend**:
  - Static hosting on Firebase Hosting. No application server, database, cloud function, or analytics SDK exists.
- **XSS Immunity**:
  - All DOM nodes are rendered strictly via `document.createTextNode` and `textContent`. Assignments to `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and `document.write` are banned and enforced via ESLint rules.

---

## Google Services Used

Every Google integration adheres to four non-negotiable principles:

1. Visible in repo code/config.
2. Runs reliably on standard developer environments without paid tiers.
3. Re-runnable on demand with a single command.
4. **Never receives user document text**.

| Service                                     | Where in the repo                                     | How to re-run                                                        | What data it sees                                             |
| :------------------------------------------ | :---------------------------------------------------- | :------------------------------------------------------------------- | :------------------------------------------------------------ |
| **Firebase Hosting**                        | `firebase.json`, `.firebaserc`                        | `npm run deploy`, `npm run deploy:preview`, `npm run serve:firebase` | Static application files only (`dist/`)                       |
| **Firebase Deploy Action**                  | `.github/workflows/firebase-hosting.yml`              | Every push or pull request on GitHub Actions                         | Static application files only                                 |
| **Lighthouse CI**                           | `lighthouserc.json`, `.github/workflows/ci.yml`       | `npm run lhci`, every push                                           | The empty app page (`./dist`)                                 |
| **Gemini API (`gemini-2.5-flash`)**         | `scripts/generate-corpus.ts`, `tests/fixtures/corpus` | `npm run corpus`                                                     | Synthetic values generated by the script; **never user text** |
| **Gemini Nano in Chrome (Optional Tier 2)** | `src/ai/on-device.ts`                                 | Second look button                                                   | The document, but **only locally on device**                  |
| **Antigravity + Gemini**                    | `PROMPT_LOG.md`                                       | Recorded development transcripts                                     | Synthetic sample data only                                    |

---

## Pages

| Path        | What it is                                                                                     |
| :---------- | :--------------------------------------------------------------------------------------------- |
| `/`         | Landing page: a Three.js stage with a lit document behind a cloth scrim, a live demo, and docs |
| `/app.html` | The redaction workspace                                                                        |

The landing page loads Three.js as a separate chunk after first paint, so the headline renders immediately. Without WebGL, a static poster stays in place, and with reduced motion the scene renders as a still frame. "Open the workspace" raises the scrim, moves the camera into the document and wipes into the workspace. Everything is bundled locally, so the page still makes no network requests after load.

## Lighthouse Scores

Measured locally with Lighthouse CI (desktop preset, `staticDistDir: ./dist`, 3 runs per page). Lowest of the three runs:

| Page        | Performance | Accessibility | Best Practices | SEO |
| :---------- | :---------- | :------------ | :------------- | :-- |
| `/app.html` | 100         | 100           | 100            | 91  |
| `/`         | 89          | 100           | 100            | 91  |

The landing page's remaining blocking time is WebGL start-up (context creation, shader compilation, and evaluating the Three.js chunk), measured in a headless browser that renders WebGL in software.

---

## Getting Started

### Prerequisites

- Node.js 22+ (tested on Node 22 & 24)
- npm 10+

### Installation & Development

```bash
# Clone repository
git clone <repo-url>
cd PromptWars

# Install pinned dependencies
npm install

# Start local development server
npm run dev
```

### Running Tests & Quality Checks

```bash
# Run all unit tests (Vitest)
npm test

# Run Playwright E2E and Axe accessibility suite
npm run test:e2e

# Run linter
npm run lint

# Build production bundle
npm run build

# Run Lighthouse CI audit
npm run lhci

# Run full green verification check (lint + test + build + test:e2e)
npm run check
```

### Synthetic Corpus Generation (Dev-only)

```bash
# Set Gemini API key in .env.local
echo "GEMINI_API_KEY=your_key_here" > .env.local

# Run generator to add new validated test fixtures
npm run corpus
```

---

## Detection Rules & Stated Limits

- **Indian Landlines**: Non-mobile Indian landlines without standard mobile prefix patterns are not matched.
- **PAN Final Check Digit**: The Income Tax Department of India check digit formula is not public; holder type is validated, but the final letter algorithm cannot be verified mathematically offline.
- **Person Names**: Names are not detected by regex rules to prevent false positives; names can optionally be scanned on-device using Chrome Built-in AI (Gemini Nano) with zero external transmission.
- **Dynamic Renumbering**: Aliases are recomputed upon document edits according to order of first appearance.

---

## Font Credits & Licensing

- **IBM Plex Sans** & **IBM Plex Mono** by Mike Abbink, Bold Monday, and IBM Corp.
- Distributed under the [SIL Open Font License (OFL 1.1)](src/fonts/OFL-ibm-plex-sans.txt).
- Font files are bundled locally in `src/fonts/` with zero remote CDN dependencies.
