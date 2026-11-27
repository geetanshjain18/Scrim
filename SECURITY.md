# Security Policy

## Threat Model: Shared-Text Leakage

"Before You Share" protects users against inadvertent data leakage when pasting sensitive escalation threads, support tickets, and logs into third-party ticketing platforms, shared channels, or generative AI chat interfaces.

### Core Architecture & Privacy Invariant

- **Zero Document Network Traffic**: All text analysis, pattern recognition, checksum verification, redaction, and file downloads are executed entirely within the user's browser client.
- **No Backend Processing**: There are no application servers, remote endpoints, cloud functions, databases, or analytics engines ingesting user documents.
- **Content Security Policy (CSP)**:
  `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; worker-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none';`
  Enforcing `connect-src 'none'` guarantees that browser APIs such as `fetch()`, `XMLHttpRequest`, `WebSocket`, `EventSource`, and `navigator.sendBeacon()` cannot initiate outbound network requests from the origin.

## What "Before You Share" Detects

- **Email Addresses**: Validated RFC 5322 style local@domain.tld with domain TLD length checks.
- **Phone Numbers**:
  - India mobile (+91, 91, or 0 followed by 10 digits starting 6–9, with spaces or hyphens).
  - International numbers (explicit `+` followed by 8–15 digits).
- **IP Addresses**:
  - IPv4: Four octets (0–255), strict numeric boundaries, no leading zeros.
  - IPv6: Hex and colon compression, validated with URL hostname parser.
- **Indian PAN**: 10 characters `[A-Z]{5}[0-9]{4}[A-Z]`, verifying valid 4th-character holder type (`P`, `C`, `H`, `F`, `A`, `T`, `B`, `L`, `J`, `G`).
- **Indian Aadhaar**: 12 digits starting 2–9 with Verhoeff checksum verification.
- **Payment Cards**: 13–19 digits validated via Luhn checksum and major issuer prefixes (Visa, Mastercard, Amex, Diners, JCB, Discover, RuPay).

## Stated Detection Limits

- **Indian Landlines**: Non-mobile Indian landlines without standard mobile prefix patterns are not matched.
- **PAN Final Check Digit**: The Income Tax Department of India check digit formula is not publicly published; holder type is validated, but the final letter algorithm cannot be verified mathematically offline.
- **Person Names**: Names are not detected by regex rules to prevent catastrophic false positives; names can optionally be scanned on-device using Chrome Built-in AI (Gemini Nano) with zero external transmission.
- **Dynamic Renumbering**: Aliases are recomputed upon document edits according to order of first appearance.

## Reporting Security Issues

If you identify any security issue or vulnerability, please contact the maintainers via GitHub repository security advisories. Because this application is entirely static and client-side, updates are deployed directly as static asset refreshes.
