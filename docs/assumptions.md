# Assumptions (defaults used until confirmed)

1. One design = one finished stock item, keyed by design number.
2. A design stays In Process until final quantity is confirmed; partial stock entries allowed.
3. Stages are sequential; a stage can be marked "not required".
4. Supplier work amount = qty x rate, manual override allowed.
5. Taxes are configured in Settings (name, rate, inclusive/exclusive). No hardcoded rates; GST fields added if needed.
6. Invoice number format: INV-<year>-<4 digits>.
7. Negative stock override: Super Admin or Manager, with a reason.
8. Sales returns: per-item partial returns.
9. Currency INR, English UI.
10. Local development only (localhost); hosting decided later.

## Added in A5
11. Discount is a percentage per line. Tax is chosen per line from the Settings tax list; inclusive tax is already inside the rate, exclusive tax is added on top. Tax details are copied onto the invoice so later tax changes don't alter old bills.
12. A sales return credits its value against the same invoice (reducing the balance due). No cash refund flow yet.
13. An invoice with payments or returns can't be cancelled yet (no refund/payment-reversal flow).
14. Stock quantities may be decimals (e.g. metres). Stock out beyond available needs an override by Super Admin or Manager.
15. Draft invoices can be edited but not deleted yet.
