# Hardware & Construction — Quotation Manager

Order-based supplies and service contracts, deliberately separate from stocked items and the existing cart. The public request form has customer contact, location and purpose, up to 40 material lines, scope/notes and one optional compressed image. The admin entry point is within the existing protected Admin panel.

1. Customer chooses Hardware & Construction Supplies or Construction & Repair Services and submits a request. The confirmation reference is not an order.
2. Admin opens Quotation Manager, selects a request, verifies materials, enters registered supplier details and prices, private costs, validity, terms and (for service contracts) scope and completion estimate. Save quotation; totals are recalculated on the server.
3. Print / Save PDF opens a customer-facing A4 quotation, without private costs or profit. Share it manually via the preferred channel.
4. Record a confirmed order only when the real customer order / required procurement authorization is available; supply its reference. Confirmation locks the quote. It does not generate an invoice, stock deduction, payment, or accounting entry.

Manual customer requests can also be entered from the manager. All requests and saved latest quotation records are paginated and filterable by status. No public listing, customer tracking, automatic notification or automatic Messenger/PDF transmission is implemented in this release.

## Security and checks
- Existing project migration 20261226152935 added only the dedicated quotation table, RLS, checks, admin RPCs, and validation trigger; no existing tables or records modified.
- Anonymous clients can only insert allowed request columns; existing MAS admin membership is checked by RLS. Admin reads use POST RPCs so previous service workers cannot cache customer details. Client JavaScript has no secret key or local persistence of pricing/request data.
- The attached-photo field is optional and accepts images only; no PDF, executable, or arbitrary file uploads. Quotation total and confirmation rules are validated in the database; version matching prevents stale updates.
- Run node tests/hardware-quotation-check.cjs from the repository root for isolated logic/markup checks. The SQL rollback test requires an authorized SQL console and verifies roles and request/quotation states without retaining test records. The public form is still subject to ordinary anonymous-submission spam; do not treat a request as procurement authorization.
