/**
 * Security Rule Verification Harness for Dirty Dozen Adversarial Payloads.
 * Maps each attack vector from security_spec.md to the rule guards that reject it.
 */

export interface AdversarialCase {
  id: number;
  collection: 'users' | 'dailyUpdates' | 'timeEntries' | 'exportedReports';
  attackVector: string;
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_TESTS: AdversarialCase[] = [
  {
    id: 1,
    collection: 'dailyUpdates',
    attackVector: 'Unauthenticated create attempt',
    payload: { userId: 'anon', date: '2026-12-10' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() requires request.auth != null',
  },
  {
    id: 2,
    collection: 'dailyUpdates',
    attackVector: 'Unverified email spoofing',
    payload: { userId: 'user123', email_verified: false },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    collection: 'dailyUpdates',
    attackVector: 'Identity spoofing across users',
    payload: { userId: 'victim_uid', date: '2026-12-10' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidDailyUpdate enforces data.userId == request.auth.uid',
  },
  {
    id: 4,
    collection: 'dailyUpdates',
    attackVector: 'Shadow field injection (isAdmin)',
    payload: { userId: 'user123', date: '2026-12-10', isAdmin: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'data.keys().hasOnly(...) rejects unknown keys',
  },
  {
    id: 5,
    collection: 'dailyUpdates',
    attackVector: 'Oversized payload (>5000 chars)',
    payload: { userId: 'user123', completedToday: 'x'.repeat(5001) },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'data.completedToday.size() <= 5000',
  },
  {
    id: 6,
    collection: 'dailyUpdates',
    attackVector: 'Forged createdAt timestamp',
    payload: { userId: 'user123', createdAt: '1999-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 7,
    collection: 'dailyUpdates',
    attackVector: 'Mutating immutable date on update',
    payload: { date: '2026-12-11' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().date == existing().date && affectedKeys().hasOnly(...)',
  },
  {
    id: 8,
    collection: 'timeEntries',
    attackVector: 'Out-of-bounds or non-integer durationMinutes',
    payload: { durationMinutes: 9999 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'data.durationMinutes is int && >= 1 && <= 1440',
  },
  {
    id: 9,
    collection: 'timeEntries',
    attackVector: 'Invalid category enum value',
    payload: { category: 'Gaming' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidCategory(data.category)',
  },
  {
    id: 10,
    collection: 'users',
    attackVector: 'Collection list scraping attempt',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'allow list: if false on /users/{userId}',
  },
  {
    id: 11,
    collection: 'exportedReports',
    attackVector: 'Malicious non-Google Docs URL injection',
    payload: { documentUrl: 'https://evil.example/phish' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'documentUrl.matches(^https://docs\\.google\\.com/document/d/...)',
  },
  {
    id: 12,
    collection: 'dailyUpdates',
    attackVector: 'Document ID poisoning (>128 chars or invalid chars)',
    payload: { updateId: '../etc/passwd' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(updateId) matches ^[a-zA-Z0-9_\\-]+$',
  },
];
