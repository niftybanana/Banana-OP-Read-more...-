# Global Banana Security Specification

## 1. Data Invariants

1. **Public Non-PII Counter**: `/globals/banana` stores only `count`, `totalClicks`, `updatedAt`, and `lastClickAt`. No emails, display names, or UIDs are stored in `/globals/banana`.
2. **Exact +$1 Increment**: Every valid create sets `count == 1` and `totalClicks == 1`. Every valid update increments both `count` and `totalClicks` by exactly `1`.
3. **24-Hour Per-User Cooldown**: A signed-in, email-verified user may only update `/clicks/{uid}` when `request.time >= existing().lastClickAt + duration.value(24, 'h')`.
4. **Atomic Sync**: Updating or creating `/globals/banana` is only allowed in the same transaction/batch where the caller's `/clicks/{uid}` sets `lastClickAt == request.time`, and updating or creating `/clicks/{uid}` is only allowed when `/globals/banana` increments by exactly `1`.
5. **Owner Isolation**: `/clicks/{userId}` may only be read, created, or updated by `request.auth.uid == userId`. Collection listing is disabled on both `/globals` and `/clicks`.
6. **Temporal Integrity**: `lastClickAt` and `updatedAt` must always equal `request.time` (client timestamps are rejected).
7. **No Deletions**: Neither `/globals/banana` nor `/clicks/{userId}` may be deleted by clients.

## 2. Adversarial "Dirty Dozen" Payloads

1. **Unverified email click**: Write to `/globals/banana` and `/clicks/{uid}` with `email_verified: false` → DENIED.
2. **Jump by +$100**: Update `/globals/banana` with `count: existing.count + 100` → DENIED.
3. **Decrement / reset attack**: Update `/globals/banana` with `count: 0` → DENIED.
4. **Counter-only spam (missing user click update)**: Update `/globals/banana` without atomically updating `/clicks/{uid}` → DENIED.
5. **Early double-click (< 24h)**: Update `/clicks/{uid}` when `request.time < existing.lastClickAt + 24h` → DENIED.
6. **Spoofed client timestamp (backdate cooldown)**: Create/update `/clicks/{uid}` with `lastClickAt` set to yesterday → DENIED.
7. **Shadow field injection**: Include extra field `isAdmin: true` in `/globals/banana` or `/clicks/{uid}` → DENIED.
8. **Cross-user read/write**: User A reads or writes `/clicks/{userB}` → DENIED.
9. **Immutability bypass**: Change `userId` on `/clicks/{uid}` during update → DENIED.
10. **Collection scraping**: `list` query on `/clicks` or `/globals` → DENIED.
11. **Oversized/malformed document ID**: Write to `/clicks/{1500-char-invalid-id}` or `/globals/other` → DENIED.
12. **Type poisoning**: Write `count: "100"` (string) or `totalUserClicks: 99` (skipping increment) → DENIED.
