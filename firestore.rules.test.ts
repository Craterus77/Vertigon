/**
 * Phase 0 TDD Specification: Dirty Dozen Adversarial Security Payloads
 * Mirrors the exact invariants enforced by firestore.rules and firebase-blueprint.json.
 */

export interface AdversarialSecurityCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  authContext: {
    uid: string | null;
    email?: string;
    email_verified?: boolean;
  };
  payload?: Record<string, unknown>;
  enforcedByRule: string;
}

export const DIRTY_DOZEN_SECURITY_CASES: AdversarialSecurityCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on StemSample Create',
    collectionPath: 'stemSamples/sample-shadow-1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-1', email: 'scout1@example.com', email_verified: true },
    payload: { id: 'sample-shadow-1', ownerId: 'scout-1', isVerified: true },
    enforcedByRule: 'isValidStemSample -> data.keys().hasOnly(...)'
  },
  {
    id: 2,
    name: 'Identity Spoofing on StemSample Create',
    collectionPath: 'stemSamples/sample-spoof-1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'attacker-1', email: 'attacker@example.com', email_verified: true },
    payload: { id: 'sample-spoof-1', ownerId: 'victim-uid-123' },
    enforcedByRule: 'isValidStemSample -> data.ownerId == request.auth.uid'
  },
  {
    id: 3,
    name: 'Unverified Email Write Attempt',
    collectionPath: 'stemSamples/sample-unverified',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-2', email: 'scout2@example.com', email_verified: false },
    payload: { id: 'sample-unverified', ownerId: 'scout-2' },
    enforcedByRule: 'isVerified() -> request.auth.token.email_verified == true'
  },
  {
    id: 4,
    name: 'Admin Email Spoof Without Email Verification',
    collectionPath: 'users/victim-uid',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'attacker-2', email: 'wattsyfb@gmail.com', email_verified: false },
    enforcedByRule: 'isAdmin() requires isVerified() before checking email'
  },
  {
    id: 5,
    name: 'Self-Assigned Admin Role on User Profile Create',
    collectionPath: 'users/attacker-3',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'attacker-3', email: 'attacker3@example.com', email_verified: true },
    payload: { uid: 'attacker-3', email: 'attacker3@example.com', displayName: 'Attacker', role: 'admin' },
    enforcedByRule: 'users create -> incoming().role == "scout" || (incoming().role == "admin" && isAdmin())'
  },
  {
    id: 6,
    name: 'Role Escalation on User Profile Update',
    collectionPath: 'users/scout-3',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-3', email: 'scout3@example.com', email_verified: true },
    payload: { role: 'admin' },
    enforcedByRule: 'users update -> incoming().role == existing().role && affectedKeys().hasOnly(["displayName","photoUrl","updatedAt"])'
  },
  {
    id: 7,
    name: 'Cross-User PII Read Attempt',
    collectionPath: 'users/other-scout-uid',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-1', email: 'scout1@example.com', email_verified: true },
    enforcedByRule: 'users get -> isOwner(userId) || isAdmin()'
  },
  {
    id: 8,
    name: 'Oversized / Malformed Document ID Poisoning',
    collectionPath: `stemSamples/${'a!'.repeat(80)}`,
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-1', email: 'scout1@example.com', email_verified: true },
    payload: { id: 'a!'.repeat(80), ownerId: 'scout-1' },
    enforcedByRule: 'isValidId(sampleId) -> size() <= 128 && matches("^[a-zA-Z0-9_\\-]+$")'
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    collectionPath: 'stemSamples/sample-backdated',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-1', email: 'scout1@example.com', email_verified: true },
    payload: { id: 'sample-backdated', ownerId: 'scout-1', createdAt: '2020-01-01T00:00:00Z' },
    enforcedByRule: 'incoming().createdAt == request.time && incoming().updatedAt == request.time'
  },
  {
    id: 10,
    name: 'Immutable OwnerId / CreatedAt Mutation',
    collectionPath: 'stemSamples/sample-existing-1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-1', email: 'scout1@example.com', email_verified: true },
    payload: { ownerId: 'scout-2' },
    enforcedByRule: 'incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt'
  },
  {
    id: 11,
    name: 'Value Poisoning on Allowed Update Key (Oversized Notes)',
    collectionPath: 'stemSamples/sample-existing-1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-1', email: 'scout1@example.com', email_verified: true },
    payload: { notes: 'x'.repeat(2500) },
    enforcedByRule: 'isValidStemSample -> data.notes is string && data.notes.size() <= 1000'
  },
  {
    id: 12,
    name: 'Orphaned Media Photo Upload Without Parent Sample',
    collectionPath: 'stemSamples/nonexistent-parent/media/photo',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-1', email: 'scout1@example.com', email_verified: true },
    payload: { sampleId: 'nonexistent-parent', ownerId: 'scout-1', mimeType: 'image/jpeg' },
    enforcedByRule: 'existsAfter(/databases/$(database)/documents/stemSamples/$(sampleId)) && getAfter(...).data.ownerId == request.auth.uid'
  },
  {
    id: 13,
    name: 'Unapproved User Listing Shared Samples',
    collectionPath: 'stemSamples',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'stranger-1', email: 'stranger@example.com', email_verified: true },
    enforcedByRule: "allow list -> ownerId == uid || isAdmin() || (visibility == 'central' && isMember())"
  },
  {
    id: 14,
    name: 'Unapproved User Uploading a Shared Sample',
    collectionPath: 'stemSamples/sample-stranger-1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'stranger-1', email: 'stranger@example.com', email_verified: true },
    payload: { id: 'sample-stranger-1', ownerId: 'stranger-1', visibility: 'central' },
    enforcedByRule: "incoming().visibility == 'private' || canUseShared()"
  },
  {
    id: 15,
    name: 'Self-Granted Membership',
    collectionPath: 'members/scout-1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    authContext: { uid: 'scout-1', email: 'scout1@example.com', email_verified: true },
    payload: { grantedAt: '__request_time__', grantedBy: 'scout-1' },
    enforcedByRule: 'allow create: if isAdmin() && ...'
  }
];
