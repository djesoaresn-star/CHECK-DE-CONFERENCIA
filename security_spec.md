# Security Specification - Ambev Armazém Check

## 1. Data Invariants
1. **User Profile Isolation**: A user document at `/users/{userId}` can only be read by its owner (`request.auth.uid == userId`) or an admin. Users cannot self-assign elevated roles (`role` must be `'conferente'` on create and is immutable by non-admins).
2. **Warehouse Ownership**: Every `/warehouses/{warehouseId}` belongs to an authenticated, email-verified `ownerId`. Only the owner or an admin may read, list, update, or delete it.
3. **Master Gate on Subcollections**: Every document in `catalogItems`, `stockItems`, `fiscalItems`, `snapshots`, `cutHistory`, `settings`, `teamMembers`, and `counts` under `/warehouses/{warehouseId}` MUST reference an existing parent warehouse whose `ownerId == request.auth.uid` (verified via `exists()` and `get()`).
4. **Strict Keys & No Shadow Fields**: Every write validates exact required keys via `data.keys().hasAll(...)` and forbids extra keys via `data.keys().hasOnly(...)` inside `isValid[Entity](data)`, including bounded `items` arrays (`<= 3000`) on `DatasetSnapshot`.
5. **Immutable Identity & Server Timestamps**: `ownerId`, `warehouseId`, `codigo`, `snapshotId`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
6. **Terminal State Locking**: Once a `PhysicalCount` document reaches `status == 'fechado'`, non-admin users cannot modify or delete it.
7. **Secure List Queries**: Every `allow list` rule evaluates `resource.data.ownerId == request.auth.uid` (or `isAdmin()`) directly; no blanket `allow list: if isSignedIn();`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read**: `get(/warehouses/wh_1)` with `auth: null` -> `PERMISSION_DENIED`.
2. **Blanket List Without Owner Filter**: `list(/warehouses)` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: User B attempts `get(/warehouses/wh_userA)` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: User B sends `ownerId: userA` on `create(/warehouses/wh_fake)` -> `PERMISSION_DENIED`.
5. **Self-Assigned Admin Role**: User creates `/users/uid` with `role: 'supervisor'` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: User includes `isVerified: true` on `PhysicalCount` create/update -> `PERMISSION_DENIED`.
7. **Resource Poisoning via Long ID**: Document ID > 128 chars or containing `/` / `$` -> `PERMISSION_DENIED`.
8. **Type Poisoning on Update**: User updates `PhysicalCount.totalSkusFisico` with a string `"999"` instead of number -> `PERMISSION_DENIED`.
9. **Client-Spoofed Timestamp**: User sends `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
10. **Orphaned Subcollection Write**: User writes to `/warehouses/nonexistent/counts/503` -> `PERMISSION_DENIED`.
11. **Terminal State Bypass**: Non-admin updates a `PhysicalCount` whose `status == 'fechado'` -> `PERMISSION_DENIED`.
12. **Unverified Email Admin Spoof**: Token with `email: 'djesoaresn@gmail.com'` and `email_verified: false` -> `PERMISSION_DENIED`.
