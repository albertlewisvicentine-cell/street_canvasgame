// Security TDD verification spec for /players/{playerId} Firestore rules.
// Validates that all "Dirty Dozen" adversarial payloads defined in security_spec.md
// are blocked by DRAFT_firestore.rules / firestore.rules.

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Unauthenticated read/write on /players/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email user writing /players/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user get from userB to /players/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Collection list query on /players',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity spoofing: ownerId !== request.auth.uid on create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Owner reassignment on update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow field injection (isAdmin: true)',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client timestamp forgery instead of serverTimestamp()',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable createdAt tampering on update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'ID poisoning (>128 chars or invalid characters)',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Array/Map size exhaustion (>120 billboardPieces or >52 letter bank keys)',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Type/boundary poisoning (negative sprayCans or invalid kittenId)',
    expected: 'PERMISSION_DENIED',
  },
] as const;
