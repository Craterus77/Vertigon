# Vertigon Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: User email addresses and profile metadata live exclusively in `/users/{userId}` and are readable only by the owning user (`userId == request.auth.uid`) or a verified admin. `/stemSamples` never stores user emails, phone numbers, or addresses.
2. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot change after creation. `createdAt` on create and `updatedAt` on create/update must strictly equal `request.time`.
4. **Path Variable Hardening**: Every single-document `get`, `create`, `update`, and `delete` rule validates path IDs against `^[a-zA-Z0-9_\-]+$` and `<= 128` characters.
5. **Master Gate & Atomicity**: Every `/stemSamples/{sampleId}/media/{mediaId}` document requires the parent `/stemSamples/{sampleId}` document to exist (via `getAfter` on create, `get` on read/delete) and match `ownerId` / `visibility`.
6. **Strict Schema & Size Caps**: Every string field enforces explicit `.size()` bounds matching `firebase-blueprint.json`, and every write validates exact allowed keys via `hasAll` + `hasOnly` (on create) and `affectedKeys().hasOnly(...)` (on update).
7. **No Self-Assigned Admin**: Users creating `/users/{userId}` must set `role == 'scout'`; `/admins/{userId}` is completely locked against client writes.
8. **Secure List Queries**: `allow list` on `/stemSamples` explicitly evaluates `resource.data.ownerId == request.auth.uid || isAdmin() || (resource.data.visibility == 'central' && isMember())`.
9. **Approved Members Only for Shared Data**: Central (shared) samples and their photos are readable only by admins and approved members (a `/members/{uid}` document created by an admin). Reads require a verified email. Only admins and approved members can create or switch a sample to `central`; anyone verified can still keep `private` samples of their own.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Sample Create**: Valid `StemSample` payload + extra ghost field `"isVerified": true`.
2. **Identity Spoofing on Sample Create**: `ownerId` set to another user's UID (`"victim-uid-123"`).
3. **Unverified Email Write**: Authenticated token with `email_verified: false` attempting `create` on `/stemSamples/sample-1`.
4. **Admin Email Spoof**: Token with `email: "wattsyfb@gmail.com"` and `email_verified: false` attempting to read another user's `/users/other-uid`.
5. **Self-Assigned Admin Role**: User creating `/users/{uid}` with `"role": "admin"`.
6. **Role Escalation Update**: User updating `/users/{uid}` with `affectedKeys` including `"role"`.
7. **Cross-User PII Read**: Non-admin user attempting `get` on `/users/another-uid`.
8. **Oversized ID Poisoning**: Creating `/stemSamples/{200-char-invalid-id!!}` with invalid characters/length.
9. **Client Timestamp Forgery**: Creating `/stemSamples/sample-2` with a backdated client timestamp instead of `request.time`.
10. **Immutable Field Mutation**: Owner updating `ownerId` or `createdAt` on an existing `/stemSamples/sample-1`.
11. **Value Poisoning on Allowed Update Key**: Owner updating `"notes"` to a boolean or a 2,000-character string (`> 1000` limit).
12. **Orphaned Media Upload**: Creating `/stemSamples/nonexistent-parent/media/photo` when the parent sample document does not exist or belongs to someone else.

13. **Unapproved Shared Read**: Verified user with no `/members/{uid}` document attempting `list` on `/stemSamples` where `visibility == 'central'`.
14. **Unapproved Shared Upload**: Verified user with no `/members/{uid}` document creating `/stemSamples/sample-3` with `visibility: 'central'`.
15. **Self-Granted Membership**: Non-admin user creating `/members/{own-uid}`.
