# Slide & Go Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`customPersonas`, `customTracks`, `raceHistory`) belongs strictly to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. Every subcollection create/update requires the parent `/users/{userId}` document to exist (`exists(...)`) and match `ownerId == request.auth.uid`.
3. All document IDs (`userId`, `personaId`, `trackId`, `entryId`) must satisfy `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, `size <= 128`).
4. Every string field enforces strict `.size()` bounds; every array enforces strict `.size() <= MAX` and first-element type check.
5. `createdAt` and `updatedAt` timestamps must strictly equal `request.time`. `ownerId` and `createdAt` are immutable on update.
6. `raceHistory` entries are append-only (no client update allowed; owner may read or delete).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get /users/userA/customPersonas/p1`.
2. **Identity Spoofing Create**: User A creates `/users/userA/customPersonas/p1` with `ownerId: "userB"`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` writes `/users/userA`.
4. **Shadow Field Injection**: Create `/users/userA` with extra ghost field `isAdmin: true`.
5. **Client Timestamp Forgery**: Create `/users/userA/raceHistory/e1` with forged `createdAt: "2020-01-01"`.
6. **ID Poisoning**: Write to `/users/userA/customTracks/../../bad$id!` or 1.5KB doc ID.
7. **Denial of Wallet String Overflow**: Write `race_name` with 2000 characters (> 60 limit).
8. **Unbounded Array Injection**: Write `obstacle_sequence` with 50 items (> 6 limit).
9. **Value Poisoning on Update**: Update `/users/userA` setting `displayName: 12345` (non-string).
10. **Immutable Field Tampering**: Update `/users/userA` attempting to alter `ownerId` or `createdAt`.
11. **History Tampering**: Attempt `update` on `/users/userA/raceHistory/e1` to change `rank: 1`.
12. **Blanket List Scraping**: User B runs unfiltered `list` query against `/users/userA/raceHistory`.
