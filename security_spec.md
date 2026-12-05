# Security Specification — Sistem Informasi Manajemen Persediaan Gudang Koperasi Marga Wiyata Makmur

## 1. Data Invariants
1. **Verified User Gate**: Every read and write on internal warehouse collections requires `request.auth != null && request.auth.token.email_verified == true` and an active user document (`isActive == true`, or bootstrapped admin email `destra.lavida@gmail.com`).
2. **Role Integrity**: Self-registration (`users/{uid}`) by non-bootstrapped users MUST enforce `role == 'PETUGAS'` and `isActive == false` so users cannot escalate themselves to `ADMIN` or auto-activate.
3. **PII Isolation**: User profiles (`users/{uid}`) containing emails and phone numbers are only readable by the document owner or an `ADMIN`.
4. **Master-Detail & Stock Atomicity**: Every `transaction_details` and `inventory_movements` document MUST verify `existsAfter()` for both its parent `transactions/{transactionId}` and referenced `items/{itemId}`.
5. **Immutable Audit Ledger & Admin Governance**: `audit_logs`, `users`, and `settings` cannot be deleted. `inventory_movements` and `transaction_details` cannot be updated. Only `ADMIN` may delete warehouse items/ledgers during an authorized full warehouse reset; `PETUGAS` cannot delete any items, transactions, or ledger documents.
6. **Non-Negative Stock & Weighted Average Safety**: `items.currentStock >= 0`, `items.currentAvgCost >= 0`, and `items.currentTotalValue >= 0` are enforced on every item create and update.
7. **Admin-Only Governance**: Only `ADMIN` can manage `users`, `settings`, `categories` deletion/deactivation, `stock_adjustments` approval, `STOK_AWAL` recording, `PEMBATALAN` reversal, and full warehouse reset.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Privilege Escalation on Self-Create**: Non-admin user creates `/users/{uid}` with `{ role: "ADMIN", isActive: true }`.
2. **Role Tampering on Self-Update**: Active `PETUGAS` updates `/users/{uid}` changing `{ role: "ADMIN" }`.
3. **PII Snooping**: `PETUGAS` reads or lists `/users/{otherUid}`.
4. **Unverified Email Bypass**: User with `email_verified: false` attempts to create `/items/item_1`.
5. **Shadow Field Injection (Ghost Field)**: `ADMIN` creates `/items/item_1` with extra undocumented field `{ secretBypass: true }`.
6. **ID Poisoning**: User attempts to write `/items/invalid$id!with*spaces` or a 500-char document ID.
7. **Negative Stock Injection**: User attempts to update `/items/item_1` with `{ currentStock: -5 }`.
8. **Silent Ledger Tampering**: User attempts to update `/inventory_movements/mov_1` or delete `/audit_logs/log_1`.
9. **Unauthorized Transaction Deletion**: `PETUGAS` attempts to delete `/transactions/tx_1`.
10. **Orphan Movement Write**: User writes `/inventory_movements/mov_orphan` without an existing/batched parent `/transactions/{transactionId}`.
11. **Unauthorized Settings Mutation**: `PETUGAS` attempts to update `/settings/app` to change `logoUrl` or `cooperativeName`.
12. **Client-Clock Timestamp Forgery**: User attempts to create `/transactions/tx_1` with a backdated `createdAt` string instead of `request.time`.
