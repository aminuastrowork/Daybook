# Security Specification & Payload-First TDD

## 1. Data Invariants

1. **Ownership Isolation**: Every `users`, `dailyUpdates`, `timeEntries`, and `exportedReports` document is strictly owned by a single verified user (`request.auth.uid` with `email_verified == true`). Cross-user reads, queries, updates, or deletes are unconditionally denied.
2. **PII Isolation**: User profile records containing `email` under `/users/{userId}` do not permit `list` operations and restrict `get` strictly to `request.auth.uid == userId`.
3. **Strict Schema & No Shadow Fields**: All document creates enforce both `hasAll(...)` and `hasOnly(...)` key allowlists; all updates enforce `isValid[Entity](incoming())` and `affectedKeys().hasOnly(...)`.
4. **Immutable Identity & Temporal Integrity**: `userId`, `uid`, and `createdAt` cannot be modified after creation. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
5. **Bounded Payloads & Valid IDs**: Document IDs must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), text sections are capped at `5000` chars, task titles at `200` chars, and `durationMinutes` is strictly bounded to integers `[1, 1440]`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target Collection | Attack Vector | Expected Result |
|---|-------------------|---------------|-----------------|
| 1 | `dailyUpdates` | Unauthenticated create attempt (`auth == null`) | `PERMISSION_DENIED` |
| 2 | `dailyUpdates` | Unverified email (`email_verified: false`) | `PERMISSION_DENIED` |
| 3 | `dailyUpdates` | Identity spoofing (`userId` set to another user's UID) | `PERMISSION_DENIED` |
| 4 | `dailyUpdates` | Shadow field injection (`{ ..., isAdmin: true }`) | `PERMISSION_DENIED` |
| 5 | `dailyUpdates` | Oversized string payload (`completedToday` > 5000 chars) | `PERMISSION_DENIED` |
| 6 | `dailyUpdates` | Client-forged `createdAt` timestamp (`!= request.time`) | `PERMISSION_DENIED` |
| 7 | `dailyUpdates` | Mutating immutable `date` or `userId` on update | `PERMISSION_DENIED` |
| 8 | `timeEntries` | Invalid duration (`durationMinutes: 0` or `9999` or float `12.5`) | `PERMISSION_DENIED` |
| 9 | `timeEntries` | Invalid category enum (`category: "Gaming"`) | `PERMISSION_DENIED` |
| 10 | `users` | Attempting to `list` `/users` collection to scrape emails | `PERMISSION_DENIED` |
| 11 | `exportedReports` | Malicious non-Google Docs URL (`https://evil.example/phish`) | `PERMISSION_DENIED` |
| 12 | `dailyUpdates` | ID poisoning (`updateId` exceeding 128 chars or containing invalid symbols) | `PERMISSION_DENIED` |
