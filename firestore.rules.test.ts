/**
 * Verification suite for the Dirty Dozen security invariants defined in security_spec.md.
 * Run against the Firebase Emulator Suite when validating rules locally.
 */
export interface DirtyDozenScenario {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Unauthenticated read on warehouse',
    operation: 'get',
    path: 'warehouses/wh_demo',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unscoped list query on warehouses',
    operation: 'list',
    path: 'warehouses',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-tenant get on another user warehouse',
    operation: 'get',
    path: 'warehouses/wh_user_a',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Owner identity spoofing on warehouse create',
    operation: 'create',
    path: 'warehouses/wh_spoof',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'wh_spoof', ownerId: 'other_uid', name: 'Spoof' },
  },
  {
    id: 5,
    name: 'Self-assigned elevated role on user profile creation',
    operation: 'create',
    path: 'users/user_b',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'user_b', displayName: 'B', email: 'b@test.com', role: 'supervisor' },
  },
  {
    id: 6,
    name: 'Shadow field injection on PhysicalCount',
    operation: 'create',
    path: 'warehouses/wh_user_b/counts/503',
    expected: 'PERMISSION_DENIED',
    payload: { codigo: '503', isApprovedOverride: true },
  },
  {
    id: 7,
    name: 'Oversized document ID poisoning (>128 chars)',
    operation: 'create',
    path: `warehouses/${'a'.repeat(140)}`,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Type poisoning on PhysicalCount update',
    operation: 'update',
    path: 'warehouses/wh_user_b/counts/503',
    expected: 'PERMISSION_DENIED',
    payload: { totalSkusFisico: 'not-a-number' },
  },
  {
    id: 9,
    name: 'Backdated client timestamp on create',
    operation: 'create',
    path: 'warehouses/wh_user_b/counts/503',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 10,
    name: 'Orphaned count write without parent warehouse',
    operation: 'create',
    path: 'warehouses/wh_nonexistent/counts/503',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Non-admin update of terminal fechado count',
    operation: 'update',
    path: 'warehouses/wh_user_b/counts/503',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'pendente' },
  },
  {
    id: 12,
    name: 'Unverified email spoofing admin email',
    operation: 'get',
    path: 'users/user_a',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Oversized or invalid snapshotId on DatasetSnapshot',
    operation: 'create',
    path: 'warehouses/wh_user_b/snapshots/unknown',
    expected: 'PERMISSION_DENIED',
    payload: { snapshotId: 'unknown', items: [] },
  },
  {
    id: 14,
    name: 'Cross-tenant write on CutHistoryEntry',
    operation: 'create',
    path: 'warehouses/wh_user_a/cutHistory/2026-12-18_503',
    expected: 'PERMISSION_DENIED',
    payload: { id: '2026-12-18_503', ownerId: 'user_b', codigo: '503', qtdCortar: 4 },
  },
];
