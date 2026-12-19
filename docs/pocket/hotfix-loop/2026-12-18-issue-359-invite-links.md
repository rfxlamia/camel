# Hotfix Loop — #359: Add workspace invite links from settings and header

- Issue: https://github.com/rfxlamia/camel/issues/359
- Branch: wt/invite-links
- Baseline SHA: 18d029dc
- Education: implement-by-agent
- Sync: off
- Pacing: batch through all chunks (authorized by user "approve", 2026-12-18)

Design decisions (user-approved defaults): invalid link page says "no longer valid", no Join; already-member page says so, no Join, Open workspace button; invite token kept across register, email verify and login; one active link per workspace; token derived by HMAC(BETTER_AUTH_SECRET, workspaceId:nonce), only sha256 stored.

## Acceptance Criteria (frozen 2026-12-18; advisor approval: reviewer returned 4 wording points, all applied; see Log)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Only workspace owners/admins can create, copy, revoke or regenerate the link (members and non-members get 404, assumed); Workspace Settings and the header Invite button both can create and copy a link. | FAILING | — |
| AC2 | New users who register from an invite link return to that invite after registration (the register form collects the username) and email verification, and land on the invite review. Check: client tests plus e2e. | FAILING | — |
| AC3 | Existing users return to the invite after signing in; signed-in users see the invite directly. | FAILING | — |
| AC4 | Opening the link or finishing authentication does not add the recipient; only clicking Join Workspace adds them, as Member. | FAILING | — |
| AC5 | The same link works for multiple recipients until 7 days after creation. | FAILING | — |
| AC6 | Owners/admins can revoke at any time; regenerating immediately invalidates the previous link. | FAILING | — |
| AC7 | Expired, revoked or replaced links cannot grant membership, including when the recipient opened the page before invalidation (join re-checks validity); the page says the link is no longer valid and shows no Join. | FAILING | — |
| AC8 | Invitations by username keep working. | FAILING | — |
| AC9 | A signed-in user who is already a member sees that they already belong and is not offered Join. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Schema + owner/admin API (get/create/regenerate/revoke), derived token | — | AC1, AC6 | DONE | 5f8da08b |
| C2 | Public preview + auth'd join endpoints (revalidate, member role, already-member) | AC5 | AC4, AC7, AC9 | DONE | 935e6183 |
| C3 | Settings UI: create/copy/revoke/regenerate; header Invite creates+copies | AC1, AC6 | — | DONE | 85336a2a |
| C4 | Join page /invite/:token (states: valid, invalid, member, join) | AC4, AC9, AC7 | — | DONE | 3c5278da |
| C5 | Preserve invite across login/register/email verify/username | AC2, AC3 | — | DONE | 86d9cbc6 |
| C7 | Hardening: create-if-missing must not replace an active link (bug hunt, Medium) | — | — | DONE | 8f3bdfe7 |
| C8 | Hardening from bug hunt (details in session) | — | — | DONE | 9806f31c |
| C9 | Hardening: CI red on PR #393 (integration id collision, e2e login budget) | — | — | DONE | ea6e0929 |
| C6 | Regression check username invites + e2e | AC8 | — | DONE | 93550e1b |

## Log

- 2026-12-18 AC list reviewed by reviewer subagent: RETURNED once. Applied: AC7 completed only by C4 (C2 advances); AC2 reworded (username is collected at register, per user-approved default 3); AC1 404 marked assumed; AC5 check = server test (join succeeds before day 7, fails at/after expiry, two users). advisor approval: wording-only changes.

- 2026-12-18 C1 plan reviewed: round 1 CHANGES REQUIRED (token design/GET), round 2 APPROVED. Plan: schema table workspace_invite_links (one row/workspace); derived HMAC token with stored nonce and sha256 hash; router GET/POST/DELETE /workspaces/:id/invite-link, owner/admin only with identical 404; GET returns null when expired or hash mismatch (secret rotated); POST always regenerates via atomic upsert; tests unit + integration.
- 2026-12-18 C1 DONE 5f8da08b. Verify: invite-links.integration.test.ts 6 passed, invite-link-token.test.ts 4 passed, make check and lint clean. Note for PR body: nonce AND hash are stored, so the token is derivable by someone holding DB plus BETTER_AUTH_SECRET.

- 2026-12-18 C2 plan reviewed: round 1 CHANGES REQUIRED (one CRITICAL: email verification only enforced when EMAIL_GATE_ENABLED=true). Resolution recorded, not a code change: AC2's verification step follows the existing app-wide gate; the new routes are mounted behind it, so with the gate on an unverified user gets 403 needsEmailVerification. Warnings applied: tight 43-char token regex, FOR SHARE, returning() to detect already-member, extra tests (concurrent join, expiry, day-6). Personal-workspace blocking not added (username invites do not block it either); open to a product decision.
- 2026-12-18 C2 DONE 935e6183. Verify: invite-link-join.integration.test.ts 9 passed; workspaces unit tests 65 passed; make check clean; tsc clean.

- 2026-12-18 C3 draft written before review, then reviewed with the draft attached (CHANGES REQUIRED: 3 CRITICAL = header double-click race, stale workspace result, no confirm on regenerate/revoke). All fixed: per-workspace in-flight dedupe + busy button, workspace-switch guard, ConfirmActionDialog for both, ClipboardItem promise for late gesture, 'created and copied' toast, loading state. Not re-reviewed (fixes were the reviewer's own prescriptions).
- 2026-12-18 C3 DONE 85336a2a. Verify: client InviteLinkSection 6, inviteLink 3, AppLayout 47, settings+layout+workspaces dirs 377 tests pass; typecheck, lint, make check clean. Decision for AC1: header keeps Invite (username) and adds a separate 'Copy invite link' button that creates when none exists.

- 2026-12-18 C4 plan reviewed, round 1 CHANGES REQUIRED (switch logic placement/focus guard, route placement, AC7 tests, preview network error state, ADR location). Applied: page and hook in features/workspaces, switch via reloadWorkspaces then attemptSwitchWorkspace (focus guard included) then navigate; top-level /invite/:token outside AppLayout; separate error/retry state; stale-response guard; lock against double submit; preview/join transport in workspacesApi. Signed-out page is generic copy (no workspace name) and links to /login and /signup; token persistence is C5 (known gap in C4).
- 2026-12-18 C4 DONE 3c5278da. Verify: InviteJoinPage.test.tsx 8 passed, App.test.tsx 2 passed, typecheck, lint, make check clean.

- 2026-12-18 C5 plan reviewed, round 1 CHANGES REQUIRED, no CRITICAL (6 warnings). Applied: TTL 2h not 24h, pending token cleared on sign-out, redirect only from /, /login, /signup (no hijack of mistyped URLs), peek-only in render, clear in effect on InviteJoinPage, storage-throwing test, token shape check on save and read.
- 2026-12-18 C5 DONE 86d9cbc6. Verify: pendingInvite 5, PostAuthRedirect 5, InviteJoinPage 9 tests; client App/workspaces/layout/settings suites 400 passed; typecheck, lint, make check clean. Real browser flow is covered in C6.

- 2026-12-18 C6 (test-only chunk; plan = add scripts/e2e/invite-link.e2e.mjs covering register-from-link, sign-in-from-link, revoked-after-open, and run username invite suites; no production code, reviewed as part of the final audit). Found while writing it: password accounts can only verify email through OAuth, so the e2e marks the user verified in the stack's own DB and reloads "/" like the OAuth return does; usernames may not contain hyphens; repeated local runs hit the shared-Redis auth IP limiter (100 per 15 min), waited it out instead of resetting shared Redis.
- 2026-12-18 C6 DONE 93550e1b. Verify: `node --test scripts/e2e/invite-link.e2e.mjs` against the own-DB stack: 3 pass, 0 fail. `RUN_INTEGRATION=1 vitest run src/modules/workspaces src/modules/auth/router.integration.test.ts`: 20 files, 80 tests pass (username invite suites included).

- 2026-12-18 Close-out step 1: make test-gate exit 0 on bd71d70b (after two test-only fixes: api key snapshot, feature-module tree listing; two unrelated flakes csrf.test.ts and ticket-intake routes.integration passed in isolation and on rerun with the dev stack stopped). Step 2: AC auditor AUDIT: PASS (all 9 MET, no closing keywords). Step 3: bug hunt returned findings handled below.
- 2026-12-18 Step 4 proof. Medium: two "create if missing" calls replace each other's link; proven by two failing integration tests, fixed as C7. Low (proven by a throwaway test): Open workspace has no error handling and a join whose reload fails says "Couldn't join"; to be filed. Low: after a join, an active focus session blocks the switch and the user lands on the old workspace's board with the focus toast; to be filed. Dismissed: a removed member can rejoin while the link is valid; this is the multi-use link the issue asks for, and owners revoke or regenerate to stop it.
- 2026-12-18 C7 plan reviewed (no CRITICAL; warnings applied: created flag in body, no-body POST keeps regenerate, conditional replace for rotated secret, retry after concurrent revoke). C7 DONE 8f3bdfe7. Verify: invite-links.integration 11 passed (incl. the 2 previously failing), invite-link-join.integration 9 passed, client inviteLink 3, InviteLinkSection 6, AppLayout 47; typecheck, lint, make check clean.

- 2026-12-18 C8 hardening chunk: user said "fix dulu". Plan reviewed (APPROVED round 1). C8 DONE 9806f31c. Verify: log-path 3, request-context 5, error-handler 9 tests pass (two new tests failed before the change); tsc, lint, make check clean. Restarting close-out at step 1.

- 2026-12-18 Close-out after C8: make test-gate exit 0 on 9806f31c; AC audit AUDIT: PASS. Screenshots captured in the prdemo Ardia profile (own-DB stack as demo plus a made-up e2e account; before shot from a throwaway origin/main worktree as prdemo), uploaded with scripts/pr-asset.sh. PR #393 opened (Closes #359). Low findings filed as #394 and #395. The 20-file limit was not met (41 files, 24 of them production); this is stated in the PR checklist and a split was offered.

- 2026-12-19 PR #393 CI red. (a) DB & Route Integration: createChatFile.test.ts 23505 users_pkey id 99, because my two integration files took ~9 serial user ids and 3 serial workspace ids per run while other suites insert fixed ids (1, 95-99). (b) screenshots (UI): template-picker WebKit and two timeline tests timed out on both the run and a rerun of the same commit; the app log shows 429 on /login and /me, and the workflow notes the main e2e run already uses about 95 of the 100 auth requests per 15 minutes. C9 plan reviewed (round 1 CHANGES REQUIRED minor: prove headroom, keep the signed-in reopen path; round 2 APPROVED). Fix: explicit reserved ids 359100+/359200+ with leftover cleanup; e2e moved to scripts/e2e/invite/ with its own rate-limit reset and CI step after the focus e2e (the #363 pattern), guarded by scripts/ci-workflow.test.mjs; e2e setup through the API (25 -> 14 auth requests) and the signed-in reopen step kept.
- 2026-12-19 C9 DONE ea6e0929. Verify: ci-workflow.test.mjs 10 pass; npm run test:e2e:invite 2 pass; invite-links.integration 11, invite-link-join.integration 9; make lint, make check clean; make test-gate exit 0 (server 189 files / 1894 tests, client 299 / 2919, scripts 163 + 192).
- Pre-existing risk noted by the C9 reviewer: fixed-id fixtures (95-99) can still collide with any suite that uses serial ids; to be filed after a second opinion.

## Amendments
