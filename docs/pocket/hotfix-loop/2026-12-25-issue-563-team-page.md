# Hotfix Loop — #563: Workspace Team page

- Issue: https://github.com/rfxlamia/camel/issues/563 (epic #238)
- Branch: feat/563-team-page
- Baseline SHA: 02ae0316
- Worktree: `.worktree/563-team-page` (client http://localhost:5323, API 3151, shared database)
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch through all chunks (authorized 2026-12-25 by the standing loop rule)
- Schema: unchanged. Workload and capacity calculations stay the existing ones.
- Collision watch: do not edit files already changed on `feat/472-project-workflow` or `feat/556-convert-type`. `DashboardView.tsx` was not among them at freeze. #556 also changes tracker convert code and `schema.sql`; this loop does not.

## Acceptance Criteria (frozen 2026-12-25)

advisor approval: The revised Team criteria match the existing workload, capacity, and member permissions, keep planned hours and without-estimate counts visible, and reuse InviteLinkSection on Team and Settings without a new formula, schema change, or extra API.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Given a member of a kanban workspace, when they choose Team in the workspace navigation, they land on /team and the page shows three regions labelled Members, Workload, and Availability. | FAILING | — |
| AC2 | Workload on /team lists each member's open counts grouped by project bucket from the existing workspace workload response, including the no-project bucket, which keeps the existing label Board. This loop adds no workload formula and no schema change. Do not hide planned hours or without-estimate counts when sprint planning or time estimates are off. | PASS | `make test-focused WORKSPACE=client FILE=src/features/workload/TeamPage.test.tsx` → 2 passed; `FILE=src/features/workload/WorkloadSection.test.tsx TEST_NAME=unestimated` → 1 passed, 20 skipped; `make check` passed @ fa0c511a |
| AC3 | Availability on /team is one region labelled Availability and renders the existing CapacityPanel from one capacity response for This week or Next week. It shows standing weekly hours, that response's exception list (ending this week or later, not filtered again), and the panel's existing capacity summary. Owners and admins can set weekly hours. A member, admin, or owner can add or remove only their own exceptions. The Workload region has no Capacity button. No new membership or workload API is added. Do not hide planned hours or without-estimate counts when sprint planning or time estimates are off. | PASS | `make test-focused WORKSPACE=client FILE=src/features/workload/WorkloadSection.test.tsx` → 21 passed; `FILE=src/features/workload/TeamPage.test.tsx` → 2 passed; `make check` passed @ 5522e8ef |
| AC4 | /dashboard no longer renders the Workload section. It still shows the KPI row, the attention section, 8-week trends, and recent activity. | PASS | `make test-focused WORKSPACE=client FILE=src/features/board/DashboardView.test.tsx` → 12 passed; `make check` passed @ 77bfc8df |
| AC5 | Members on /team reuses ManageMembersSection, InviteMemberSection, and InviteLinkSection. Every member can see the list. Owners and admins can invite by username and can remove a member who is not themselves and not the owner. Only the owner can change a role or transfer ownership. Owners and admins also see and can cancel pending invites, as ManageMembersSection already does. Owners and admins can create, copy, regenerate, and revoke the invite link, as InviteLinkSection already does. A plain member cannot invite, change roles, remove, transfer, or manage the invite link. InviteLinkSection is exported from the settings index and reused, not copied. Settings → Members keeps these same sections. | FAILING | — |

Out of this loop, still open on #563: Project → Overview, Project → Reports, and project-view links (#471). The PR says `Refs #563`.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Kanban nav Team, signed-in /team, page in features/workload renders existing WorkloadSection | AC2 | AC1 | DONE | fa0c511a |
| C2 | Remove WorkloadSection from DashboardView only | AC4 | — | DONE | 77bfc8df |
| C3 | One Availability region; week control and Capacity button leave Workload; one useCapacity call | AC3 | AC1 | DONE | 5522e8ef |
| C4 | Members region reuses member, username-invite, and invite-link sections | AC1, AC5 | — | TODO | — |

## Coverage

| AC | Advanced by | Completed by |
|----|-------------|--------------|
| AC1 | C1, C3 | C4 |
| AC2 | — | C1 |
| AC3 | — | C3 |
| AC4 | — | C2 |
| AC5 | — | C4 |

## Log

- 2026-12-25 AC list returned once, then approved after the user chose invite links on Team as well as Settings, and chose to keep planned hours and without-estimate counts visible.
- 2026-12-25 advisor approval recorded above. Batch run recorded. Sync off.
- 2026-12-25 C1 plan review round 1 BLOCKED. CRITICAL: a one-member fixture hits the solo empty state and never shows project buckets. Use two members and do not change WorkloadSection to force the test. WARNINGs accepted into the next plan: mock useWorkspace and getCapacity, replace the full KANBAN_NAV list, assert the Board img name, import WorkloadSection from its leaf.
- 2026-12-25 C1 plan reviewed (APPROVED round 2). Warnings applied while implementing: second member is Carol with no buckets so the Board img is unique; segment assertions use findByRole. Plan verbatim:
  - What: Add a Team entry to the kanban sidebar and a signed-in /team page that renders the existing WorkloadSection with no behavior change.
  - Where: `client/src/layout/sidebar/navItems.ts`, `client/src/layout/sidebar/navItems.test.ts`, `client/src/App.tsx`, new `client/src/features/workload/TeamPage.tsx` and `TeamPage.test.tsx`, and the export in `client/src/features/workload/index.ts`.
  - How: Insert `{ to: "/team", label: "Team", icon: Users, tint: "bg-cat-mint-200 text-cat-mint-700" }` in NAV_ITEMS immediately after the Dashboard item, and add `/team` to the KANBAN_NAV path list only. Lazy-load the named export `TeamPage` from the workload barrel as `path: "team"` under AppLayout, before the splat. TeamPage imports WorkloadSection from `./WorkloadSection`, not from the barrel. It uses `useWorkspace().activeWorkspaceId` and the shell `mx-auto max-w-6xl space-y-8 p-6 md:p-8`. A null id renders nothing. Do not edit WorkloadSection, DashboardView, settings, tracker, board column files, or schema.
  - Test: Write the checks first. Replace the KANBAN_NAV `toEqual` list in `navItems.test.ts` so it ends with `/team` after `/dashboard`. Assert AGENT_NAV is unchanged and `getModeFromPath("/team")` is `kanban`. `TeamPage.test.tsx` mocks `./workloadApi` and `useWorkspace`. The success mock returns `activeWorkspaceId: 5` plus the settings, role, and user that WorkloadSection reads, and mocks `getCapacity`. The fixture has two members: Alice's "Mobile app" bucket plus a null-project bucket, and a second member, copied from the WORKLOAD fixture in `WorkloadSection.test.tsx`. Expect the Workload heading, an img whose accessible name matches `/^Mobile app:/`, and an img whose accessible name matches `/^Board:/`. The null-id case expects no Workload heading. Then run `make test-focused` on both files, then `make check`, from the worktree.
  - Edge: `/team` is not added to AGENT_NAV. A one-member fixture would hide the buckets behind the solo empty state, so the fixture has two members and WorkloadSection is not changed to make the test pass. No new API and no second workload formula.
- 2026-12-25 C1 DONE fa0c511a. Verify: TeamPage.test.tsx → 2 passed; navItems.test.ts → 16 passed; WorkloadSection.test.tsx TEST_NAME=unestimated → 1 passed; make check passed.
- 2026-12-25 C2 plan reviewed (APPROVED round 1). Warning applied: the red run uses `make test-focused` on DashboardView.test.tsx before the production edit. Plan verbatim:
  - What: Remove the Workload section from the Dashboard. Keep the four KPI tiles, the attention section, 8-week trends, and recent activity.
  - Where: `client/src/features/board/DashboardView.tsx` and `client/src/features/board/DashboardView.test.tsx` only. No other board or column file.
  - How: Delete the `WorkloadSection` import from `../workload` and the render `{workspaceId !== null && <WorkloadSection workspaceId={workspaceId} />}`. Keep the `AttentionSection` import and render. The 8-week trends block stays behind `!historyError`, and Recent activity stays.
  - Test: Before the production edit, add assertions. In "renders the four flow metrics with week-over-week deltas", after "5 done" appears, expect `queryByTestId("workload-section")` to be null and the headings "8-week trends" and "Recent activity" to be present. In "shows work needing attention next to the four flow tiles, even when trends fail", expect the same workload test id to be absent while `attention-section` and the four tiles stay. Run that file and confirm the workload assertion fails while the section is still rendered. Then remove the render and run `make test-focused WORKSPACE=client FILE=src/features/board/DashboardView.test.tsx`, then `make check`, from the worktree.
  - Edge: A history failure still shows attention and the four tiles and still has no workload section. Re-check that `feat/472-project-workflow` and `feat/556-convert-type` do not modify `DashboardView.tsx` immediately before editing. If they do, stop and ask the user.
- 2026-12-25 C2 DONE 77bfc8df. Verify: DashboardView.test.tsx red first (2 workload assertions failed, 10 passed), then 12 passed. make check passed. No overlap on DashboardView.tsx.
- 2026-12-25 C3 plan review round 1 BLOCKED. The test list missed duplicate text, listitem counts, empty-state names, the stale Zed match, and the closed-panel alert. Round 2 APPROVED. Warnings applied: `findAllByText` length 2, await the Next week button, and assert the short alert is absent. Plan verbatim:
  - What: On Team, show Availability as its own labelled region with the existing CapacityPanel visible whenever the workload has loaded, driven by the one useCapacity call already inside WorkloadSection. Remove the Capacity button and move the week control out of the Workload header into that region. Workload rows keep the summary and focus line from that same response.
  - Where: `client/src/features/workload/WorkloadSection.tsx`, `WorkloadSection.test.tsx`, and `TeamPage.test.tsx`. No new API, formula, schema change, second useCapacity, or public export.
  - How: Render a sibling `<section aria-labelledby="availability-heading">` after the Workload `</section>`, only when `state.status === "ready"`. The h2 uses `id="availability-heading"` and `className="font-semibold text-sm text-neutral-800"`. Inside: the existing Week SegmentedControl and CapacityPanel with `key={workspaceId}`. Delete `capacityOpen`, `capacityFor`, the Capacity button, the closed-panel alert branch, and the now-unused `buttonGhostClass` import. Do not show two capacity alerts. One useCapacity stays in WorkloadSection. The two sections share one parent `div` with `space-y-8`.
  - Test: Change these assertions first, run `make test-focused` on `WorkloadSection.test.tsx`, and confirm those cases fail before editing the component. Point `rows()` at `within` the region named Workload. `shows capacity in a row` and `switches between this week and the next`: `findAllByText` length 2 for "0 h planned of 32 h this week" and for the next-week line. On Next week, await the Next week button, then getCapacity call count rises by one and the last call is `(1, "next")`. `shows rows, not the idle state`: count listitems only in the Workload region and expect "2 without estimate" in both regions. `shows a calm empty state when nobody has open work`: "Ann" is absent in the Workload region and present in Availability. `a solo workspace (role %s)`: "Solo" is absent in the Workload region and present in Availability. `ignores a stale response`: `findAllByText("Zed")` has length 2 and "Bob" is absent. `keeps the counts when capacity cannot load`: the alert text is "Couldn't load capacity. Refresh the page to try again.", the exact short text "Couldn't load capacity." is absent, and the Workload region still has three listitems. Remove the Capacity click in `opens capacity also when the workspace has a single member` and `shows a solo member's week in the capacity panel`; "Weekly hours for Bob" and "4 h overdue" stay unique. In TeamPage.test, after the Board img appears, expect heading Availability, no button named Capacity, and getCapacity called once with `(5, "this")`. Then run both focused files and `make check`.
  - Edge: Availability is not mounted during workload loading or workload error, because CapacityPanel needs the loaded member list. A capacity error still shows the workload rows and the panel's single alert. Solo and idle teams still show the member name in Availability. Planned hours and "without estimate" stay visible in both regions. The panel key drops drafts when the workspace id changes. Re-check `feat/472-project-workflow` and `feat/556-convert-type` before editing.
- 2026-12-25 C3 DONE 5522e8ef. Verify: WorkloadSection.test.tsx red first (12 failed, 9 passed), then 21 passed. TeamPage.test.tsx red first (1 failed, 1 passed), then 2 passed. make check passed. Overlap re-check of WorkloadSection.tsx, WorkloadSection.test.tsx, and TeamPage.test.tsx against both branches was empty. CapacityPanel still receives `canEdit={canManage}` and `currentUserId={user.id}`.

## Amendments

- A1 2026-12-25 User: "Juga tampil di Team" for invite links. "Tetap tampil (Recommended)" for planned hours and without-estimate counts.
