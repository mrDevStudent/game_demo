# Campus Quest Firestore Security Specification

## 1. Data Invariants
1. **No-Delete Guarantee**: No client (not even a verified admin) may delete documents in `/questSubmissions/{submissionId}`, `/participantAccounts/{accountKey}`, or `/admins/{uid}`. `allow delete: if false;` across all collections.
2. **Admin Isolation**: Reading, listing, archiving, and editing `/questSubmissions/{submissionId}` is strictly restricted to verified administrators (`isAdmin()`, verified via `request.auth.token.email_verified == true` matching the provisioned admin email or `/admins/{uid}` existence). Listing `/participantAccounts` is strictly restricted to verified admins (`isVerifiedAdminEmail()`).
3. **Participant Account Privacy & Enumeration Resistance**: Participant accounts in `/participantAccounts/{accountKey}` are keyed by deterministic SHA-256 account hashes (`^acc_[a-f0-9]{32}$`), store no emails/phones/addresses or raw questionnaire answers, disallow unauthenticated `list` queries, and expose single-document `get` only to callers who already know the exact registered full name hash.
4. **Atomic Two-Stage Lifecycle**:
   - **Stage 1 (`pre_completed`)**: Creating `/participantAccounts/{accountKey}` (`postCompleted == false`) and `/questSubmissions/{submissionId}` (`stageStatus == 'pre_completed'`, `preAnswers.size() == 20`, `answers.size() == 0`) must happen atomically in one `writeBatch` verified via `existsAfter`/`getAfter`.
   - **Stage 2 (`completed`)**: Updating `/questSubmissions/{submissionId}` (`stageStatus: 'pre_completed' -> 'completed'`, `answers.size() == 20`) and `/participantAccounts/{accountKey}` (`postCompleted: false -> true`) must happen atomically in one `writeBatch`, preserving all immutable Stage 1 fields (`participant`, `accountKey`, `demographics`, `preAnswers`, `preDurationMs`, `createdAt`).
5. **Terminal State Locking**: Once `/participantAccounts/{accountKey}.postCompleted == true` and `/questSubmissions/{submissionId}.stageStatus == 'completed'`, no unauthenticated participant can ever modify either document again. Only verified administrators can edit/archive records via `isAdmin()`.
6. **Strict Payload Schema & Boundaries**: All incoming documents must pass `isValidSubmissionPayload(incoming())` / `isValidParticipantAccount(incoming())` with exact required/allowed keys (`hasAll` + `hasOnly`), bounded strings/arrays, and server timestamps (`request.time`).

## 2. Adversarial ("Dirty Dozen") Payloads Blocked by Rules
1. Unauthenticated `get` / `list` on `/questSubmissions` -> `PERMISSION_DENIED`.
2. Unauthenticated `list` on `/participantAccounts` to scrape student names/sections -> `PERMISSION_DENIED`.
3. Signed-in non-admin user `get` / `list` on `/questSubmissions` -> `PERMISSION_DENIED`.
4. Spoofed admin email with `email_verified: false` -> `PERMISSION_DENIED`.
5. Admin `delete` on `/questSubmissions/{id}` or `/participantAccounts/{id}` -> `PERMISSION_DENIED` (`allow delete: if false`).
6. Creating `/participantAccounts/{id}` without atomically creating its paired `questSubmissions/{submissionId}` -> `PERMISSION_DENIED` (`existsAfter` / `getAfter` fails).
7. Creating `/questSubmissions/{id}` without atomically creating its paired `participantAccounts/{accountKey}` -> `PERMISSION_DENIED`.
8. Unauthenticated `update` attempting to modify a submission already in terminal state `stageStatus == 'completed'` -> `PERMISSION_DENIED`.
9. Unauthenticated Stage 2 `update` attempting to tamper with `preAnswers`, `demographics`, or `participant` -> `PERMISSION_DENIED` (immutability + `affectedKeys().hasOnly(...)`).
10. Unauthenticated `update` on `/participantAccounts/{id}` trying to alter `preScorePercent` or `submissionId` -> `PERMISSION_DENIED`.
11. Shadow-field injection on create/update (`extraAdminFlag: true`) -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
12. Invalid `accountKey` format (not matching `^acc_[a-f0-9]{32}$`) or client-forged `createdAt`/`updatedAt` (`!= request.time`) -> `PERMISSION_DENIED`.
