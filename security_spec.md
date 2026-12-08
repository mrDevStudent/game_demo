# Campus Quest Firestore Security Specification

## 1. Data Invariants
1. **No-Delete Guarantee**: No client (not even a verified admin) may delete documents in `/appConfig/{configId}`, `/questSubmissions/{submissionId}`, `/participantAccounts/{accountKey}`, `/sessionProgress/{accountKey}`, `/activityLogs/{logId}`, `/syncRecoveryQueue/{recoveryId}`, or `/admins/{uid}`. `allow delete: if false;` across all collections.
2. **Admin-Only Simulation Mode Switching (`/appConfig/simulationMode`)**: Only verified administrators (`isAdmin()`) may create or update `/appConfig/simulationMode` (`activeStage: 'pre' | 'post'`, `updatedBy == request.auth.token.email`, `updatedAt == request.time`). Participants may read only the single `simulationMode` document (`allow get`) without admin login. `allow list: if false;`.
3. **Participant Access & Query-Bounded Lookup**: Participants do NOT need an admin login to participate. Direct lookups on `/participantAccounts/{accountKey}` and `/sessionProgress/{accountKey}` (`get`) require a valid 36-char SHA-256 account key (`^acc_[a-f0-9]{32}$`), while `list` queries on `/sessionProgress` and all reads (`get` & `list`) on `/questSubmissions` and `/activityLogs` remain restricted to verified admins (`isAdmin()` / `isVerifiedAdminEmail()`). `/participantAccounts` `list` queries enforce `request.query.limit != null && request.query.limit <= 1000 && resource.data.preAnsweredCount == 20` unless `isVerifiedAdminEmail()`.
4. **Atomic Two-Stage Lifecycle**:
   - **Stage 1 (`pre_completed`)**: Creating `/participantAccounts/{accountKey}` (`postCompleted == false`) and `/questSubmissions/{submissionId}` (`stageStatus == 'pre_completed'`, `preAnswers.size() == 20`, `answers.size() == 0`) must happen atomically in one `writeBatch` verified via `existsAfter`/`getAfter`.
   - **Stage 2 (`completed`)**: Updating `/questSubmissions/{submissionId}` (`stageStatus: 'pre_completed' -> 'completed'`, `answers.size() == 20`, `surveyResponses.size() == 20`, strictly constrained `affectedKeys()`) and `/participantAccounts/{accountKey}` (`postCompleted: false -> true`) must happen atomically in one `writeBatch`, preserving all immutable Stage 1 fields (`participant`, `accountKey`, `demographics`, `preAnswers`, `preDurationMs`, `createdAt`).
5. **Per-Question Cloud Checkpoints (`/sessionProgress/{accountKey}`)**: Saves Q1–Q20 room answers and Part IV Survey ratings immediately as participants answer so returning with the same full name restores remaining items cleanly. Enforces `isValidSessionProgress(incoming())`, bounded arrays (`<= 5` per room, `<= 4` roomOrder, `<= 20` part4Ratings), immutable `accountKey` and `createdAt`, and server `updatedAt == request.time`.
6. **Append-Only Live Activity Logs (`/activityLogs/{logId}`)**: Any active session may create immutable milestone logs (`entered_pre`, `completed_pre`, `entered_post`, `entered_survey`, `completed_post_survey`, `post_save_failed`) validated by `isValidActivityLog(incoming())` with `createdAt == request.time`. `allow update, delete: if false;` and reads are Admin-only (`isVerifiedAdminEmail()`).
7. **Retired Sync Recovery Queue (`/syncRecoveryQueue/{recoveryId}`)**: Client and admin reads/writes disabled (`allow read, write: if false;`) now that direct per-question checkpoints and activity logs replace the sync queue.

## 2. Adversarial ("Dirty Dozen") Payloads Blocked by Rules
1. Unauthenticated or non-admin user attempting to update `/appConfig/simulationMode` -> `PERMISSION_DENIED`.
2. Admin attempting to write an invalid `activeStage` or forged `updatedBy` -> `PERMISSION_DENIED`.
3. Unauthenticated `list` on `/appConfig`, `/questSubmissions`, `/sessionProgress`, or `/activityLogs` -> `PERMISSION_DENIED`.
4. Unauthenticated `list` on `/participantAccounts` without `limit <= 1000` and `where('preAnsweredCount', '==', 20)` -> `PERMISSION_DENIED`.
5. Unauthenticated `get` on `/questSubmissions/{submissionId}` or `/activityLogs/{logId}` -> `PERMISSION_DENIED`.
6. Spoofed admin email with `email_verified: false` -> `PERMISSION_DENIED`.
7. Admin `delete` on any collection -> `PERMISSION_DENIED` (`allow delete: if false`).
8. Creating `/participantAccounts/{id}` without atomically creating its paired `questSubmissions/{submissionId}` -> `PERMISSION_DENIED`.
9. Updating or deleting an `/activityLogs/{logId}` entry -> `PERMISSION_DENIED` (`allow update, delete: if false`).
10. Over-sized `answeredByRoom` (>5 per room) or `part4Ratings` (>20) on `/sessionProgress/{accountKey}` -> `PERMISSION_DENIED`.
11. Shadow-field injection on create/update (`extraAdminFlag: true`) -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
12. Invalid `accountKey` format or client-forged `createdAt`/`updatedAt` (`!= request.time`) -> `PERMISSION_DENIED`.
