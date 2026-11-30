# Campus Quest Firestore Security Specification

## 1. Data Invariants
1. **No-Delete Guarantee**: No client (not even a verified admin) may delete documents in `/appConfig/{configId}`, `/questSubmissions/{submissionId}`, `/participantAccounts/{accountKey}`, or `/admins/{uid}`. `allow delete: if false;` across all collections.
2. **Admin-Only Simulation Mode Switching (`/appConfig/simulationMode`)**: Only verified administrators (`isAdmin()`) may create or update `/appConfig/simulationMode` (`activeStage: 'pre' | 'post'`, `updatedBy == request.auth.token.email`, `updatedAt == request.time`). Participants may read only the single `simulationMode` document (`allow get`) so the landing page reflects whether Pre-Simulation or Post-Simulation is active without requiring admin login to participate. `allow list: if false;`.
3. **Participant Access & Query-Bounded Lookup**: Participants do NOT need an admin login to enter Pre-Simulation or Post-Simulation. Direct lookups on `/participantAccounts/{accountKey}` (`get`) require a valid 36-char SHA-256 account key (`^acc_[a-f0-9]{32}$`), and `list` queries for the Post-Simulation searchable name dropdown must enforce `request.query.limit != null && request.query.limit <= 1000 && resource.data.preAnsweredCount == 20` (unless `isVerifiedAdminEmail()`). All reads (`get` & `list`) on `/questSubmissions` (full answers, timestamps, spatial samples, admin notes) remain strictly restricted to verified admins (`isAdmin()` / `isVerifiedAdminEmail()`).
4. **Atomic Two-Stage Lifecycle**:
   - **Stage 1 (`pre_completed`)**: Creating `/participantAccounts/{accountKey}` (`postCompleted == false`) and `/questSubmissions/{submissionId}` (`stageStatus == 'pre_completed'`, `preAnswers.size() == 20`, `answers.size() == 0`) must happen atomically in one `writeBatch` verified via `existsAfter`/`getAfter`.
   - **Stage 2 (`completed`)**: Updating `/questSubmissions/{submissionId}` (`stageStatus: 'pre_completed' -> 'completed'`, `answers.size() == 20`, `surveyResponses.size() == 20`) and `/participantAccounts/{accountKey}` (`postCompleted: false -> true`) must happen atomically in one `writeBatch`, preserving all immutable Stage 1 fields (`participant`, `accountKey`, `demographics`, `preAnswers`, `preDurationMs`, `createdAt`).
5. **Terminal State Locking**: Once `/participantAccounts/{accountKey}.postCompleted == true` and `/questSubmissions/{submissionId}.stageStatus == 'completed'`, Stage 2 completion cannot be re-run; only the explicit Admin Dashboard edit/archive branch (`isAdmin()`, `editedBy == request.auth.token.email`) remains permitted.
6. **Strict Payload Schema & Boundaries**: All incoming documents must pass `isValidAppConfig(incoming())`, `isValidParticipantAccount(incoming())`, and `isValidSubmissionPayload(incoming())` with exact required/allowed keys (`hasAll` + `hasOnly`), bounded strings/arrays, and server timestamps (`request.time`).

## 2. Adversarial ("Dirty Dozen") Payloads Blocked by Rules
1. Unauthenticated or non-admin user attempting to update `/appConfig/simulationMode` to switch between Pre-Sim and Post-Sim -> `PERMISSION_DENIED`.
2. Admin attempting to write an invalid `activeStage` (e.g., `'quiz'`) or forged `updatedBy` to `/appConfig/simulationMode` -> `PERMISSION_DENIED`.
3. Unauthenticated `list` on `/appConfig` or `/questSubmissions` -> `PERMISSION_DENIED`.
4. Unauthenticated `list` on `/participantAccounts` without `limit <= 1000` and `where('preAnsweredCount', '==', 20)` -> `PERMISSION_DENIED`.
5. Unauthenticated `get` on `/questSubmissions/{submissionId}` (contains full demographic + response archive) -> `PERMISSION_DENIED`.
6. Spoofed admin email with `email_verified: false` -> `PERMISSION_DENIED`.
7. Admin `delete` on `/appConfig/simulationMode`, `/questSubmissions/{id}`, or `/participantAccounts/{id}` -> `PERMISSION_DENIED` (`allow delete: if false`).
8. Creating `/participantAccounts/{id}` without atomically creating its paired `questSubmissions/{submissionId}` -> `PERMISSION_DENIED` (`existsAfter` / `getAfter` fails).
9. Creating `/questSubmissions/{id}` without atomically creating its paired `participantAccounts/{accountKey}` -> `PERMISSION_DENIED`.
10. Stage 2 `update` attempting to re-submit after terminal state `stageStatus == 'completed'` / `postCompleted == true` -> `PERMISSION_DENIED`.
11. Shadow-field injection on create/update (`extraAdminFlag: true`) -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
12. Invalid `accountKey` format (not matching `^acc_[a-f0-9]{32}$`) or client-forged `createdAt`/`updatedAt` (`!= request.time`) -> `PERMISSION_DENIED`.
