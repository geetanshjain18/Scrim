export const SAMPLE_NAME = 'ticket-48213.txt';

export const SAMPLE_TEXT = `TICKET #48213 Priority P2 Opened 2026-11-26 09:14 IST
Subject: Refund not received, charged twice (ref 1732612440)
-- Customer, via web form ------------------------------------------
From: Riya Kapoor <riya.kapoor@northwind.example>
Hi, I was charged twice for order ORD-7741-2290 on 24 Nov. Card used was
4111 1111 1111 1111. Please call me on +91 98200 41736 after 6 PM, or
WhatsApp 098200 41736 if I miss it. For KYC my PAN is AFZPK7190K and my
Aadhaar is 4812 0375 5910.
-- Agent notes (internal) ------------------------------------------
Verified by OTP. Reply sent to riya.kapoor@Northwind.Example.
Gateway shows the duplicate under txn 5532 8841 0927 6613 (internal
reference, not a card). Invoice no. 529104471862. SKU HXRDQ4410M.
Second card on file: 5555-5555-5555-4444. Corporate Amex for the
reimbursement: 3782 822463 10005. Escalated to billing.ops@northwind.example,
cc riya.kapoor@northwind.example. Customer's manager, Dev Malhotra,
is reachable at +44 20 7946 0958. His Aadhaar on the claim form:
729403188661.
-- Gateway log -----------------------------------------------------
2026-11-26T09:13:58Z gw-02 POST /v2/refunds 502 client=203.0.113.42 upstream=10.20.4.17
2026-11-26T09:14:02Z gw-02 retry=1 client=203.0.113.42 build=v2.10.4.1 took=10:42:07
2026-11-26T09:14:05Z edge client=2001:db8:85a3::8a2e:370:7334 via=198.51.100.7
2026-11-26T09:14:09Z gw-02 bad_header x-fwd=256.14.2.9 ts=1732612449`;
