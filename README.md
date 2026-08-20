# POSv2.0

Restaurant POS version 2.0 (subscription).

## Stack choice

This repository uses a minimal **Vite + React + TypeScript** frontend.

## Getting started

From the repository root:

```bash
npm install
npm run dev
```

## Available scripts

- `npm run dev` — start the Vite development server
- `npm run build` — create a production build
- `npm run lint` — run Oxlint on the project

## Default logins

- manager / manager123
- waiter / waiter123
- cashier / cashier123
- developer / developer123

## Implemented feature overview

- Role-based login and screen/action gating for manager, waiter, cashier, and developer.
- Manager settings:
  - user/login CRUD (name, password, role, enabled/disabled)
  - restaurant configuration (restaurant name + currency)
  - food item CRUD with discount, categories, display target (bar/kitchen), enabled/disabled, and search
  - inventory management (beginning stock, in/replenish, out/used, computed ending stock) with add/modify/search
- Orders and payments:
  - order entry from enabled food items
  - tips, overpayment handling, and computed change
  - split bills (equal split and by-item split)
  - per-payment transaction records including tip, paid amount, and change
- Receipt printing for completed orders with restaurant info, currency formatting, ordered items, totals, tips, paid amount, and change.
- Inventory deduction on completed order payment with stock consistency checks.
- Sales reports (daily, weekly, monthly) with revenue totals and order counts.
- Developer-only subscription management with expiration date and login restriction when expired.

## Notes and assumptions

- Data persistence is implemented with browser `localStorage` (no backend/database layer exists in this repository yet).
- Inventory deduction matches order item names to inventory item names (case-insensitive).
