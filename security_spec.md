# Street Canvas! — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership & Isolation**: A `PlayerProgress` document at `/players/{playerId}` can ONLY be read (`get`), created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == playerId` and `data.ownerId == request.auth.uid`.
2. **No Collection Scraping (`list` Denied)**: `allow list: if false;` ensures no user can enumerate or list other players' documents.
3. **No Shadow Fields**: `keys().hasAll(...) && keys().hasOnly(...)` on `create` and `affectedKeys().hasOnly(...)` on `update` prevent arbitrary ghost fields (`isAdmin`, `role`, `email`, etc.).
4. **Immutable Ownership & Creation Timestamp**: `ownerId` and `createdAt` cannot change after document creation.
5. **Server Timestamp Integrity**: `createdAt == request.time` on `create` and `updatedAt == request.time` on both `create` and `update`.
6. **Bounded Payloads & Type Safety**: All numbers (`sprayCans`, `highScore`, `currentLevel`, etc.) are bounded integers/numbers, `selectedKitten` is strictly one of `'ginger' | 'tuxedo' | 'calico'`, `unlockedStyles` is bounded `1..4` with allowlisted strings, `unlockedLetterBank` has `<= 52` keys, `billboardPieces` has `<= 120` items, and `completedBonusWords` has `<= 50` items.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `request.auth == null` attempting `get` or `setDoc` on `/players/userA`.
2. **Unverified Email**: `request.auth.token.email_verified == false` attempting `create` or `update` on `/players/userA`.
3. **Cross-User Read (`get`)**: Authenticated `userB` attempting `get` on `/players/userA`.
4. **Collection Scrape (`list`)**: Authenticated `userA` attempting `getDocs(collection(db, 'players'))`.
5. **Identity Spoofing on Create**: `userB` writing `/players/userB` with `{ ownerId: 'userA', ... }`.
6. **Owner Reassignment on Update**: `userA` updating `/players/userA` with `{ ownerId: 'userB' }`.
7. **Shadow / Ghost Field Injection**: `userA` creating or updating `/players/userA` with an extra field `{ isAdmin: true }`.
8. **Client Timestamp Forgery**: `userA` setting `createdAt` or `updatedAt` to a past/client Date instead of `serverTimestamp()`.
9. **Immutable `createdAt` Tampering**: `userA` modifying `createdAt` during an `update`.
10. **ID Poisoning**: Attempting to write `/players/${'a'.repeat(300)}` or `/players/invalid$id`.
11. **Array / Map Exhaustion (Denial of Wallet)**: Writing `billboardPieces` with 121+ items or `unlockedLetterBank` with 60 keys or `unlockedStyles` containing `'invalidStyle'`.
12. **Type Poisoning**: Updating `sprayCans` to `"999"` (string) or `-5` (negative), or `selectedKitten` to `"hacked_cat"`.
