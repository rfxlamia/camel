import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
	collectGitDiff,
	parseNameStatusOutput,
	unquoteGitPath,
} from "./git-diff.mjs";
import { countRawLines, LINE_BUDGET_MAX } from "./line-budget.mjs";
import { FEATURES } from "./map.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const cliScript = join(repoRoot, "scripts/check-feature-modules.mjs");

describe("Cycle 1 — git-diff parser (unit)", () => {
	it("classifies add/modify/rename/copy/delete and applies ignore rules", () => {
		const fixture = [
			"A\tclient/src/features/board/new.ts",
			"M\tserver/src/modules/tracker/item.ts",
			"R100\tserver/src/old.ts\tserver/src/modules/tracker/renamed.ts",
			"R085\tserver/src/edited-old.ts\tserver/src/modules/tracker/renamed-edit.ts",
			"C100\tserver/src/copy-src.ts\tserver/src/modules/tracker/copied.ts",
			"D\tserver/src/modules/tracker/removed.ts",
			'A\t"path with spaces/client.ts"',
			"A\tcamel-lottie/foo.ts",
			"A\tREADME.md",
			"A\tclient/src/styles.css",
		].join("\n");

		const result = parseNameStatusOutput(fixture);

		assert.deepEqual(result.new, [
			"client/src/features/board/new.ts",
			"path with spaces/client.ts",
		]);
		assert.deepEqual(result.modified, ["server/src/modules/tracker/item.ts"]);
		assert.deepEqual(result.renamed, [
			{
				from: "server/src/old.ts",
				to: "server/src/modules/tracker/renamed.ts",
				similarity: 100,
				kind: "rename",
			},
			{
				from: "server/src/edited-old.ts",
				to: "server/src/modules/tracker/renamed-edit.ts",
				similarity: 85,
				kind: "rename-with-edit",
			},
		]);
		assert.deepEqual(result.copied, [
			{
				from: "server/src/copy-src.ts",
				to: "server/src/modules/tracker/copied.ts",
				similarity: 100,
			},
		]);
		assert.deepEqual(result.deleted, ["server/src/modules/tracker/removed.ts"]);
	});

	it("defaults merge-base ref to origin/main and accepts override", () => {
		assert.equal(
			parseNameStatusOutput("", { baseRef: undefined }).baseRef,
			"origin/main",
		);
		assert.equal(
			parseNameStatusOutput("", { baseRef: "feature/foo" }).baseRef,
			"feature/foo",
		);
	});

	it("lists source files excluding deleted and non-ts paths", () => {
		const fixture = [
			"A\tclient/src/a.ts",
			"D\tclient/src/gone.ts",
			"A\tclient/src/a.tsx",
			"A\tclient/src/readme.md",
		].join("\n");
		const result = parseNameStatusOutput(fixture);
		assert.deepEqual(result.sourceFiles.sort(), [
			"client/src/a.ts",
			"client/src/a.tsx",
		]);
		assert.ok(!result.sourceFiles.includes("client/src/gone.ts"));
	});

	it("decodes C-quoted octal and tab escapes in git pathnames", () => {
		assert.equal(unquoteGitPath('"caf\\303\\251.ts"'), "café.ts");
		assert.equal(
			unquoteGitPath('"client/src/foo\\tbar.ts"'),
			"client/src/foo\tbar.ts",
		);

		const result = parseNameStatusOutput('A\t"caf\\303\\251.ts"\n');
		assert.deepEqual(result.new, ["café.ts"]);
	});
});

describe("Cycle Map — map data (unit)", () => {
	it("lists locked features, kernel-in-waiting, and scan roots", async () => {
		const map = await import("./map.mjs");

		const expectedFeatures = [
			"board",
			"starred",
			"search",
			"tracker",
			"my-work",
			"agent",
			"chat",
			"focus",
			"settings",
			"workspaces",
			"notifications",
			"activity",
			"auth",
			"checklist",
			"comments",
			"workload",
			"github",
			"messages",
		];
		assert.deepEqual([...map.FEATURES].sort(), [...expectedFeatures].sort());
		assert.deepEqual(map.SCAN_ROOTS, ["client/src", "server/src"]);
		assert.deepEqual(map.KERNEL_IN_WAITING, []);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/workItemMutations.ts")),
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/lib/workItemMutations.ts")),
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/trackerUtils.ts")),
			"expected kernel home client/src/shared/trackerUtils.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/lib/trackerUtils.ts")),
			"expected leftover client/src/lib/trackerUtils.ts to be gone",
		);
		for (const name of [
			"trackerRollup.ts",
			"trackerSearch.ts",
			"trackerViewPrefs.ts",
			"trackerItemMutationQueue.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/shared/${name}`)),
				`expected kernel home client/src/shared/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/lib/${name}`)),
				`expected leftover client/src/lib/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/TrackerGlyphs.tsx")),
			"expected kernel home client/src/shared/TrackerGlyphs.tsx",
		);
		assert.ok(
			!existsSync(
				join(repoRoot, "client/src/components/tracker/TrackerGlyphs.tsx"),
			),
			"expected leftover client/src/components/tracker/TrackerGlyphs.tsx to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/popoverPlacement.ts")),
			"expected kernel home client/src/shared/popoverPlacement.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/lib/popoverPlacement.ts")),
			"expected leftover client/src/lib/popoverPlacement.ts to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/TrackerPropertyPicker.tsx")),
			"expected kernel home client/src/shared/TrackerPropertyPicker.tsx",
		);
		assert.ok(
			!existsSync(
				join(
					repoRoot,
					"client/src/components/tracker/TrackerPropertyPicker.tsx",
				),
			),
			"expected leftover client/src/components/tracker/TrackerPropertyPicker.tsx to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/boardViewUtils.ts")),
			"expected kernel home client/src/shared/boardViewUtils.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/lib/boardViewUtils.ts")),
			"expected leftover client/src/lib/boardViewUtils.ts to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/taskCreateContracts.ts")),
			"expected kernel home client/src/shared/taskCreateContracts.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/lib/taskCreateContracts.ts")),
			"expected leftover client/src/lib/taskCreateContracts.ts to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/caretRect.ts")),
			"expected kernel home client/src/shared/caretRect.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/lib/caretRect.ts")),
			"expected leftover client/src/lib/caretRect.ts to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/imageAttachments.ts")),
			"expected kernel home client/src/shared/imageAttachments.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/lib/imageAttachments.ts")),
			"expected leftover client/src/lib/imageAttachments.ts to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/ImageUploadPopover.tsx")),
			"expected kernel home client/src/shared/ImageUploadPopover.tsx",
		);
		assert.ok(
			!existsSync(
				join(repoRoot, "client/src/components/ImageUploadPopover.tsx"),
			),
			"expected leftover client/src/components/ImageUploadPopover.tsx to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/imageAttachments.test.ts")),
			"expected kernel home client/src/shared/imageAttachments.test.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/lib/imageAttachments.test.ts")),
			"expected leftover client/src/lib/imageAttachments.test.ts to be gone",
		);
		assert.ok(
			existsSync(
				join(repoRoot, "client/src/shared/ImageUploadPopover.test.tsx"),
			),
			"expected kernel home client/src/shared/ImageUploadPopover.test.tsx",
		);
		assert.ok(
			!existsSync(
				join(repoRoot, "client/src/components/ImageUploadPopover.test.tsx"),
			),
			"expected leftover client/src/components/ImageUploadPopover.test.tsx to be gone",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/CardAttachmentDialogs.tsx")),
			"expected kernel home client/src/shared/CardAttachmentDialogs.tsx",
		);
		{
			// T9 moved CardAttachments into features/board; assert the new home.
			const boardAttachments = "client/src/features/board/CardAttachments.tsx";
			assert.ok(
				existsSync(join(repoRoot, boardAttachments)),
				`expected board home ${boardAttachments}`,
			);
			assert.ok(
				!existsSync(
					join(repoRoot, "client/src/components/CardAttachments.tsx"),
				),
				"expected leftover client/src/components/CardAttachments.tsx to be gone",
			);
		}
		for (const name of [
			"TaskTitleEditor.tsx",
			"taskFieldDefinitions.tsx",
			"taskMetadataDraft.ts",
			"TaskFieldCommandPopover.tsx",
			"TaskMetadataCatalogProvider.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/shared/${name}`)),
				`expected kernel home client/src/shared/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/components/task-entry/${name}`)),
				`expected leftover client/src/components/task-entry/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/tracker/index.ts")),
			"expected features/tracker public API client/src/features/tracker/index.ts",
		);
		for (const name of [
			"TrackerProgressBar.tsx",
			"TrackerProjectCard.tsx",
			"TrackerProjectsTab.tsx",
			"TrackerConfirmDialog.tsx",
			"TrackerProjectHeader.tsx",
			"TrackerProjectCreateModal.tsx",
			// TrackerTabs.tsx was deleted in #264 (Projects left Tracker).
			"TrackerChangelog.tsx",
			"TrackerDateFields.tsx",
			"TrackerProperties.tsx",
			"TrackerPhaseEditor.tsx",
			"trackerAuxiliaryState.ts",
			"trackerRowPickerOptions.tsx",
			"trackerRowKebabMenuChrome.ts",
			"TrackerRowShell.tsx",
			"TrackerRowMemberLabel.tsx",
			"TrackerRowDatePopover.tsx",
			"TrackerRowKebabMenuFields.tsx",
			"TrackerRowKebabMenu.tsx",
			"TrackerRowKebabTrigger.tsx",
			"useTrackerRowOpenPicker.ts",
			"TrackerRow.tsx",
			"TrackerSection.tsx",
			"TrackerPhaseSection.tsx",
			"TrackerPhaseSectionRows.tsx",
			"TrackerCreateModal.tsx",
			"useTrackerCreateModal.ts",
			"trackerCreateLock.ts",
			"TrackerCreateMetadataFields.tsx",
			"trackerCreatePickerOptions.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/tracker/${name}`)),
				`expected features/tracker home client/src/features/tracker/${name}`,
			);
		}
		for (const name of [
			"TrackerCreateModal.test.tsx",
			"TrackerCreateMetadataFields.test.tsx",
			"TrackerRow.test.tsx",
			"TrackerRowDatePopover.test.tsx",
			"TrackerRowKebabMenu.test.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/tracker/${name}`)),
				`expected features/tracker test home client/src/features/tracker/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/components/tracker/${name}`)),
				`expected leftover client/src/components/tracker/${name} to be gone`,
			);
		}
		assert.ok(
			!map.KERNEL_IN_WAITING.some((p) => p.endsWith("work-item-response.ts")),
		);
		assert.ok(
			existsSync(join(repoRoot, "server/src/lib/work-item-response.ts")),
		);
		assert.ok(
			!existsSync(join(repoRoot, "server/src/routes/work-item-response.ts")),
		);
		assert.ok(!map.KERNEL_IN_WAITING.some((p) => p.endsWith("work-items.ts")));
		assert.ok(!map.KERNEL_IN_WAITING.some((p) => p.endsWith("helpers.ts")));
		assert.ok(
			!map.KERNEL_IN_WAITING.some((p) => p.endsWith("vocabulary-response.ts")),
		);
		assert.ok(
			!map.KERNEL_IN_WAITING.some((p) => p.endsWith("tracker-item-parsers.ts")),
		);
		assert.ok(
			!existsSync(join(repoRoot, "server/src/lib/tracker-activity.ts")),
			"tracker-activity.ts was removed with the old tracker_events writer",
		);
		for (const name of [
			"tracker-assignees.ts",
			"workspace-mutation-lock.ts",
			"work-item-create-metadata.ts",
			"work-item-events.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/lib/${name}`)),
				`expected kernel home server/src/lib/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		for (const name of [
			"card-assignees.ts",
			"card-response.ts",
			"card-response.test.ts",
			"card-response.integration.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/lib/${name}`)),
				`expected kernel home server/src/lib/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		// T9 moved board product routers into modules/board; assert the new homes.
		for (const name of ["board.ts", "cards.ts", "card-create.ts"]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/board/${name}`)),
				`expected board home server/src/modules/board/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/my-work/index.ts")),
			"expected features/my-work public API client/src/features/my-work/index.ts",
		);
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/my-work/index.ts")),
			"expected server/src/modules/my-work/index.ts",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/pages/MyWorkPage.tsx")),
			"expected MyWorkPage to remain under client/src/pages/MyWorkPage.tsx",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/chat/index.ts")),
			"expected features/chat public API client/src/features/chat/index.ts",
		);
		for (const name of [
			"ChatRuntimeProvider.tsx",
			"modelAdapter.ts",
			"threadListAdapter.ts",
			"ui.tsx",
			"ChatAttachment.tsx",
			"ChatErrorBubble.tsx",
			"ChatMessage.tsx",
			"useChatStream.ts",
			"chatToolTrace.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/chat/${name}`)),
				`expected features/chat home client/src/features/chat/${name}`,
			);
		}
		for (const name of [
			"ChatRuntimeProvider.test.tsx",
			"ChatMessage.test.tsx",
			"useChatStream.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/chat/${name}`)),
				`expected features/chat test home client/src/features/chat/${name}`,
			);
		}
		for (const name of [
			"client/src/chat/ChatRuntimeProvider.tsx",
			"client/src/chat/ChatRuntimeProvider.test.tsx",
			"client/src/chat/modelAdapter.ts",
			"client/src/chat/threadListAdapter.ts",
			"client/src/chat/ui.tsx",
			"client/src/components/chat/ChatAttachment.tsx",
			"client/src/components/chat/ChatErrorBubble.tsx",
			"client/src/components/chat/ChatMessage.tsx",
			"client/src/components/chat/ChatMessage.test.tsx",
			"client/src/hooks/useChatStream.ts",
			"client/src/hooks/useChatStream.test.ts",
			"client/src/lib/chatToolTrace.ts",
		]) {
			assert.ok(
				!existsSync(join(repoRoot, name)),
				`expected leftover ${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/chat/index.ts")),
			"expected server/src/modules/chat/index.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "server/src/chat/routes.ts")),
			"expected leftover server/src/chat/routes.ts to be gone",
		);
		assert.ok(
			!existsSync(join(repoRoot, "server/src/agent/llm.ts")),
			"expected leftover server/src/agent/llm.ts to be gone after agent wave-2",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/pages/ChatPage.tsx")),
			"expected ChatPage to remain under client/src/pages/ChatPage.tsx",
		);
		for (const name of [
			"MyWorkDetailContent.tsx",
			"MyWorkDetailSheet.tsx",
			"MyWorkDetailSheetFrame.tsx",
			"MyWorkDoneAction.tsx",
			"MyWorkDoneActionView.tsx",
			"MyWorkHeader.tsx",
			"MyWorkList.tsx",
			"MyWorkPageView.tsx",
			"MyWorkRow.tsx",
			"MyWorkRowParts.tsx",
			"MyWorkSessionError.tsx",
			"MyWorkStates.tsx",
			"MyWorkToolbar.tsx",
			"myWorkDataLoader.ts",
			"myWorkDoneActionState.ts",
			"useDelayedLoading.ts",
			"useMyWorkData.ts",
			"useMyWorkDoneAction.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/my-work/${name}`)),
				`expected features/my-work home client/src/features/my-work/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/components/my-work/${name}`)),
				`expected leftover client/src/components/my-work/${name} to be gone`,
			);
		}
		for (const name of [
			"MyWorkDoneAction.test.tsx",
			"MyWorkRow.test.tsx",
			"myWorkDataLoader.test.ts",
			"useDelayedLoading.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/my-work/${name}`)),
				`expected features/my-work test home client/src/features/my-work/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/components/my-work/${name}`)),
				`expected leftover client/src/components/my-work/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/pages/MyWorkDetailSheet.test.tsx")),
			"expected MyWorkDetailSheet.test.tsx under client/src/pages/",
		);
		assert.ok(
			!existsSync(
				join(
					repoRoot,
					"client/src/components/my-work/MyWorkDetailSheet.test.tsx",
				),
			),
			"expected leftover client/src/components/my-work/MyWorkDetailSheet.test.tsx to be gone",
		);
		for (const name of [
			"myWorkMutationReconciliation.ts",
			"myWorkMutationReconciliation.test.ts",
			"myWorkNavigation.ts",
			"myWorkOrdering.test.ts",
			"myWorkOrdering.ts",
			"myWorkSearch.test.ts",
			"myWorkSearch.ts",
			"myWorkSourceNavigation.ts",
			"myWorkStatus.ts",
			"myWorkTestSupport.ts",
			"myWorkUtils.test.ts",
			"myWorkUtils.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/my-work/${name}`)),
				`expected features/my-work home client/src/features/my-work/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/lib/${name}`)),
				`expected leftover client/src/lib/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/my-work/myWork.ts")),
			"expected client/src/features/my-work/myWork.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/api/myWork.ts")),
			"expected leftover client/src/api/myWork.ts to be gone",
		);
		for (const name of [
			"my-work.ts",
			"my-work-router.ts",
			"my-work-service.ts",
			"my-work-data-source.ts",
			"my-work-query-parser.ts",
			"my-work-types.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/my-work/${name}`)),
				`expected server/src/modules/my-work/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/tracker/index.ts")),
			"expected server/src/modules/tracker/index.ts",
		);
		for (const name of [
			"tracker-items.ts",
			"tracker-item-create.ts",
			"tracker-item-update.ts",
			"tracker-item-read.ts",
			"tracker-item-delete.ts",
			"tracker-item-reorder.ts",
			"tracker-item-route-helpers.ts",
			"tracker-projects.ts",
			"tracker-phases.ts",
			"tracker-vocabularies.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/tracker/${name}`)),
				`expected server/src/modules/tracker/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/focus/index.ts")),
			"expected features/focus public API client/src/features/focus/index.ts",
		);
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/focus/index.ts")),
			"expected server/src/modules/focus/index.ts",
		);
		for (const name of [
			"FocusTimer.tsx",
			"FocusTimer.test.tsx",
			"focusDuration.ts",
			"focusDuration.test.ts",
			"focusGuards.ts",
			"focusGuards.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/focus/${name}`)),
				`expected features/focus home client/src/features/focus/${name}`,
			);
		}
		assert.ok(
			!existsSync(join(repoRoot, "client/src/components/FocusTimer.tsx")),
			"expected leftover client/src/components/FocusTimer.tsx to be gone",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/components/FocusTimer.test.tsx")),
			"expected leftover client/src/components/FocusTimer.test.tsx to be gone",
		);
		for (const name of [
			"focusDuration.ts",
			"focusDuration.test.ts",
			"focusGuards.ts",
			"focusGuards.test.ts",
		]) {
			assert.ok(
				!existsSync(join(repoRoot, `client/src/lib/${name}`)),
				`expected leftover client/src/lib/${name} to be gone`,
			);
		}
		for (const name of [
			"focus-session.ts",
			"focus-session-repo.ts",
			"focus-session-inputs.ts",
			"focus-session-membership.ts",
			"focus-config.ts",
			"focus-config.test.ts",
			"focus-session-membership.test.ts",
			"focus-session.test.ts",
			"focus-session.lifecycle.test.ts",
			"focus-session.switch.test.ts",
			"focus-session.switch.integration.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/focus/${name}`)),
				`expected server/src/modules/focus/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		for (const name of [
			"FocusSessionContext.tsx",
			"FocusSessionContext.test.tsx",
			"FocusSessionContext.guards.test.tsx",
			"FocusEntryButton.tsx",
			"FocusEntryButton.test.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/focus/${name}`)),
				`expected client/src/features/focus/${name}`,
			);
		}
		for (const path of [
			"client/src/context/FocusSessionContext.tsx",
			"client/src/context/FocusSessionContext.test.tsx",
			"client/src/context/FocusSessionContext.guards.test.tsx",
			"client/src/components/FocusEntryButton.tsx",
			"client/src/components/FocusEntryButton.test.tsx",
			"client/src/shared/FocusEntryButton.tsx",
		]) {
			assert.ok(
				!existsSync(join(repoRoot, path)),
				`expected leftover ${path} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/pages/FocusPage.tsx")),
			"expected FocusPage to remain under client/src/pages/FocusPage.tsx",
		);
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/agent/index.ts")),
			"expected server/src/modules/agent/index.ts",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/agent/index.ts")),
			"expected features/agent public API client/src/features/agent/index.ts",
		);
		for (const name of [
			"AgentBoardHeader.tsx",
			"AgentBoardVisual.tsx",
			"AgentChatPanel.tsx",
			"AgentComposer.tsx",
			"ArtifactCard.tsx",
			"ArtifactCard.test.tsx",
			"useAgentChat.ts",
			"agentColumnState.ts",
			"agentColumnState.test.ts",
			"agentFollowUp.ts",
			"AgentCardDetail.tsx",
			"AgentCardDetail.test.tsx",
			"useAgentBoard.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/agent/${name}`)),
				`expected features/agent home client/src/features/agent/${name}`,
			);
		}
		for (const name of [
			"agentStream.ts",
			"agentStream.test.ts",
			"agentBoardSync.ts",
			"agentBoardSync.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/agent/${name}`)),
				`expected wave-2 helper client/src/features/agent/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/lib/${name}`)),
				`expected leftover client/src/lib/${name} to be gone`,
			);
		}
		for (const name of [
			"artifact.ts",
			"artifact.test.ts",
			"service.ts",
			"service.test.ts",
			"templates.ts",
			"templates.test.ts",
			"ticket-intake/completeness.ts",
			"ticket-intake/completeness.test.ts",
			"ticket-intake/history.ts",
			"ticket-intake/history.test.ts",
			"ticket-intake/linear-client.ts",
			"ticket-intake/linear-client.test.ts",
			"ticket-intake/rate-limits.ts",
			"ticket-intake/rate-limits.test.ts",
			"ticket-intake/retry.ts",
			"ticket-intake/retry.test.ts",
			"tools/createFile.ts",
			"tools/createFile.test.ts",
			"tools/queryBoardData.ts",
			"tools/queryBoardData.test.ts",
			"tools/registry.ts",
			"tools/registry.test.ts",
			"tools/trace.ts",
			"tools/trace.test.ts",
			"tools/webSearch.ts",
			"tools/webSearch.test.ts",
			"llm.ts",
			"llm.test.ts",
			"routes.ts",
			"routes.test.ts",
			"pipeline.integration.test.ts",
			"ticket-intake/llm.ts",
			"ticket-intake/llm.test.ts",
			"ticket-intake/routes.ts",
			"ticket-intake/routes.test.ts",
			"ticket-intake/routes.integration.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/agent/${name}`)),
				`expected server/src/modules/agent/${name}`,
			);
		}
		for (const name of [
			"server/src/agent/service.ts",
			"server/src/agent/llm.ts",
			"server/src/agent/llm.test.ts",
			"server/src/agent/routes.ts",
			"server/src/agent/routes.test.ts",
			"server/src/agent/pipeline.integration.test.ts",
			"server/src/agent/ticket-intake/llm.ts",
			"server/src/agent/ticket-intake/llm.test.ts",
			"server/src/routes/ticket-intake.ts",
			"server/src/routes/ticket-intake.test.ts",
			"server/src/routes/ticket-intake.integration.test.ts",
			"client/src/components/ArtifactCard.tsx",
			"client/src/components/AgentCardDetail.tsx",
			"client/src/components/AgentCardDetail.test.tsx",
			"client/src/hooks/useAgentBoard.ts",
		]) {
			assert.ok(
				!existsSync(join(repoRoot, name)),
				`expected leftover ${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/pages/AgentPage.tsx")),
			"expected AgentPage to remain under client/src/pages/AgentPage.tsx",
		);
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/agent/HistoryPage.tsx")),
			"expected HistoryPage under client/src/features/agent/HistoryPage.tsx",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/pages/HistoryPage.tsx")),
			"expected leftover client/src/pages/HistoryPage.tsx to be gone",
		);
		assert.equal(
			readFileSync(
				join(repoRoot, "client/src/features/agent/index.ts"),
				"utf8",
			).trim(),
			[
				"import {",
				"\tcreateAgentApi,",
				"\ttype TicketHistoryEntry,",
				"\ttype TicketIntakeChatResponse,",
				"\ttype TicketIntakeDraft,",
				'} from "./agentApi";',
				"",
				"// Load transport factories before UI re-exports, which can import the facade.",
				'export { default as AgentBoardHeader } from "./AgentBoardHeader";',
				'export { default as AgentBoardVisual } from "./AgentBoardVisual";',
				'export { default as AgentCardDetail } from "./AgentCardDetail";',
				'export { default as AgentChatPanel } from "./AgentChatPanel";',
				'export { default as AgentComposer } from "./AgentComposer";',
				"export type {",
				"\tAgentArtifact,",
				"\tAgentBoard,",
				"\tAgentCard,",
				"\tAgentCardOutput,",
				"\tAgentColumn,",
				"\tAgentEvent,",
				"\tToolTraceItem,",
				'} from "./agentTypes";',
				'export { default as HistoryPage } from "./HistoryPage";',
				'export { useAgentBoard } from "./useAgentBoard";',
				'export { useAgentChat } from "./useAgentChat";',
				"export {",
				"\tcreateAgentApi,",
				"\ttype TicketHistoryEntry,",
				"\ttype TicketIntakeChatResponse,",
				"\ttype TicketIntakeDraft,",
				"};",
			].join("\n"),
			"agent index must expose the UI and extracted transport public API",
		);
		assert.match(
			readFileSync(join(repoRoot, "client/vitest.config.ts"), "utf8"),
			/setupFiles: \["\.\/src\/shared\/testSetup\.ts"\]/,
			"real API facade imports require the shared jsdom canvas shim",
		);
		const testSetup = readFileSync(
			join(repoRoot, "client/src/shared/testSetup.ts"),
			"utf8",
		);
		assert.match(testSetup, /HTMLCanvasElement\.prototype/);
		assert.doesNotMatch(
			testSetup,
			/vi\.mock/,
			"shared setup must not mock feature factories or UI",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/test-setup.ts")),
			"T9 must not add a global Lottie test setup",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/shared/test-setup.ts")),
			"T7 must not add a global Lottie test setup",
		);
		const importPathRules = readFileSync(
			join(repoRoot, "scripts/feature-modules/import-paths.mjs"),
			"utf8",
		);
		for (const target of [
			"client/src/features/agent/agentStream",
			"client/src/features/agent/agentBoardSync",
		]) {
			assert.doesNotMatch(
				importPathRules,
				new RegExp(target.replaceAll("/", "\\\\/")),
				`agent target must not be allowlisted: ${target}`,
			);
		}
	});

	it("Board wave-1 relocates product files while preserving legacy orchestrators", () => {
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/board/index.ts")),
			"expected features/board public API client/src/features/board/index.ts",
		);
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/board/index.ts")),
			"expected server/src/modules/board/index.ts",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/context/BoardContext.tsx")),
			"expected leftover client/src/context/BoardContext.tsx to be gone",
		);
		assert.ok(
			!existsSync(join(repoRoot, "server/src/routes/cards.ts")),
			"expected leftover server/src/routes/cards.ts to be gone",
		);
		assert.ok(
			!existsSync(join(repoRoot, "server/src/routes/board.ts")),
			"expected leftover server/src/routes/board.ts to be gone",
		);
		for (const name of [
			"ContextPanel.tsx",
			"ContextPanel.test.tsx",
			"ContextPanel.attachments.test.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/board/${name}`)),
				`expected client/src/features/board/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/components/${name}`)),
				`expected leftover client/src/components/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/pages/BoardPage.tsx")),
			"expected BoardPage to remain under client/src/pages/BoardPage.tsx",
		);
		assert.ok(
			!existsSync(join(repoRoot, "client/src/features/board/BoardPage.tsx")),
			"expected BoardPage not to move into features/board/ yet",
		);
		for (const name of [
			"TrackerProjectsTab.tsx",
			"TrackerChangelog.tsx",
			"TrackerRow.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/components/tracker/${name}`)),
				`expected tracker stub client/src/components/tracker/${name} to remain`,
			);
		}
		assert.equal(LINE_BUDGET_MAX, 300, "LINE_BUDGET_MAX must stay 300");
	});

	it("Chrome extract retargets every importer", () => {
		assert.equal(LINE_BUDGET_MAX, 300, "LINE_BUDGET_MAX must stay 300");
		// T9 moved BoardContext into features/board; assert the new home.
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/board/BoardContext.tsx")),
			"BoardContext must live under features/board/ after T9",
		);
		for (const name of [
			"TrackerProjectsTab.tsx",
			"TrackerChangelog.tsx",
			"TrackerRow.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/components/tracker/${name}`)),
				`expected tracker stub client/src/components/tracker/${name} to remain`,
			);
		}
		const chromeHomes = [
			"PageHeader.tsx",
			"EmptyState.tsx",
			"LoadingCamel.tsx",
			"Toast.tsx",
			"Toast.test.tsx",
			"PresenceBar.tsx",
			"SuccessAnimation.tsx",
			"ToolTraceView.tsx",
			"ToolTraceView.test.tsx",
			"ToastContext.tsx",
			"ToastContext.test.tsx",
			"PresenceContext.tsx",
			"PresenceContext.test.tsx",
			"title.ts",
			"title.test.ts",
			"toolTrace.ts",
			"toolTrace.test.ts",
			"myWorkTypes.ts",
			"WorkspaceContext.tsx",
			"WorkspaceContext.test.tsx",
			"workspaceSelection.ts",
			"workspaceSelection.test.ts",
			"workspaceSwitcher.ts",
			"workspaceSwitcher.test.ts",
			"FloatingChatButton.tsx",
			"TicketIntakeChatOverlay.tsx",
			"PreviewScreen.tsx",
			// inputClass.ts was removed by #362 (shared form controls).
			"AutoErrorListener.tsx",
			"TicketIntakeChatPanel.tsx",
			"TicketIntakeChatPanel.test.tsx",
			"useTicketIntakeChat.ts",
			"useTicketIntakeChat.test.ts",
			"useTicketIntakeChat.integration.test.tsx",
			"PreviewScreen.test.tsx",
			"FloatingChatButton.test.tsx",
			"AutoErrorListener.test.tsx",
			"ticketIntakeBus.ts",
			"ticketIntakeBus.test.ts",
			"agentQueue.ts",
			"agentQueue.test.ts",
		];
		for (const name of chromeHomes) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/shared/${name}`)),
				`expected kernel home client/src/shared/${name}`,
			);
		}
		const chromeLeftovers = [
			"client/src/components/PageHeader.tsx",
			"client/src/components/EmptyState.tsx",
			"client/src/components/LoadingCamel.tsx",
			"client/src/components/Toast.tsx",
			"client/src/components/Toast.test.tsx",
			"client/src/components/PresenceBar.tsx",
			"client/src/components/SuccessAnimation.tsx",
			"client/src/components/ToolTrace.tsx",
			"client/src/components/ToolTrace.test.tsx",
			"client/src/context/ToastContext.tsx",
			"client/src/context/ToastContext.test.tsx",
			"client/src/context/PresenceContext.tsx",
			"client/src/context/PresenceContext.test.tsx",
			"client/src/context/WorkspaceContext.tsx",
			"client/src/context/WorkspaceContext.test.tsx",
			"client/src/lib/title.ts",
			"client/src/lib/title.test.ts",
			"client/src/lib/toolTrace.ts",
			"client/src/lib/toolTrace.test.ts",
			"client/src/lib/workspaceSelection.ts",
			"client/src/lib/workspaceSelection.test.ts",
			"client/src/lib/workspaceSwitcher.ts",
			"client/src/lib/workspaceSwitcher.test.ts",
			"client/src/lib/ticketIntakeBus.ts",
			"client/src/lib/ticketIntakeBus.test.ts",
			"client/src/lib/agentQueue.ts",
			"client/src/lib/agentQueue.test.ts",
			"client/src/types/myWork.ts",
			"client/src/hooks/useTicketIntakeChat.ts",
			"client/src/hooks/useTicketIntakeChat.test.ts",
			"client/src/hooks/useTicketIntakeChat.integration.test.tsx",
			"client/src/components/ticketIntake/FloatingChatButton.tsx",
			"client/src/components/ticketIntake/TicketIntakeChatOverlay.tsx",
			"client/src/components/ticketIntake/PreviewScreen.tsx",
			"client/src/components/ticketIntake/inputClass.ts",
			"client/src/components/ticketIntake/AutoErrorListener.tsx",
			"client/src/components/ticketIntake/ChatPanel.tsx",
			"client/src/components/ticketIntake/ChatPanel.test.tsx",
			"client/src/components/ticketIntake/PreviewScreen.test.tsx",
			"client/src/components/ticketIntake/FloatingChatButton.test.tsx",
			"client/src/components/ticketIntake/AutoErrorListener.test.tsx",
		];
		for (const path of chromeLeftovers) {
			assert.ok(
				!existsSync(join(repoRoot, path)),
				`expected leftover ${path} to be gone`,
			);
		}
	});

	it("Auth screens become page orchestrators", () => {
		for (const name of [
			"AuthPage.tsx",
			"AuthPage.test.tsx",
			"EmailGatePage.tsx",
			"EmailGatePage.test.tsx",
			"PickUsernamePage.tsx",
			"PickUsernamePage.test.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/pages/${name}`)),
				`expected page home client/src/pages/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `client/src/components/${name}`)),
				`expected leftover client/src/components/${name} to be gone`,
			);
		}
		for (const name of ["authApi.ts", "index.ts", "user.ts"]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/auth/${name}`)),
				`expected auth module home client/src/features/auth/${name}`,
			);
		}
	});

	it("Settings relocates product files while SettingsPage stays a page", () => {
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/settings/index.ts")),
			"expected features/settings public API client/src/features/settings/index.ts",
		);
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/settings/index.ts")),
			"expected server/src/modules/settings/index.ts",
		);
		for (const name of [
			"LogoCropper.tsx",
			"ManageMembersSection.tsx",
			"ManageMembersSection.test.tsx",
			"settingsValidation.ts",
			"settingsValidation.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/settings/${name}`)),
				`expected features/settings home client/src/features/settings/${name}`,
			);
		}
		for (const path of [
			"client/src/components/LogoCropper.tsx",
			"client/src/components/settings/ManageMembersSection.tsx",
			"client/src/components/settings/ManageMembersSection.test.tsx",
			"client/src/lib/settingsValidation.ts",
			"client/src/lib/settingsValidation.test.ts",
		]) {
			assert.ok(
				!existsSync(join(repoRoot, path)),
				`expected leftover ${path} to be gone`,
			);
		}
		for (const name of ["settings.ts", "settings.test.ts"]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/settings/${name}`)),
				`expected server/src/modules/settings/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/pages/SettingsPage.tsx")),
			"expected SettingsPage to remain under client/src/pages/SettingsPage.tsx",
		);
	});

	it("Workspaces relocates server routers while kernel chrome stays and presence joins the realtime kernel", () => {
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/workspaces/index.ts")),
			"expected server/src/modules/workspaces/index.ts",
		);
		for (const name of [
			"workspaces.ts",
			"workspaces.delete.test.ts",
			"workspaces.patch.test.ts",
			"workspaces.post.test.ts",
			"members.ts",
			"members.mutations.test.ts",
			"members.notification.test.ts",
			"members.focus-session.integration.test.ts",
			"members-mutations.integration.test.ts",
			"members-role.patch.integration.test.ts",
			"invites.ts",
			"invites.notification.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/workspaces/${name}`)),
				`expected server/src/modules/workspaces/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "client/src/shared/WorkspaceContext.tsx")),
			"expected WorkspaceContext to remain in client/src/shared/",
		);
		assert.ok(
			existsSync(join(repoRoot, "server/src/realtime/presence-router.ts")),
			"expected presence router in the realtime kernel",
		);
		assert.ok(
			!existsSync(join(repoRoot, "server/src/routes/presence.ts")),
			"expected leftover server/src/routes/presence.ts to be gone",
		);
		const workspaceFeature = readdirSync(
			join(repoRoot, "client/src/features/workspaces"),
		);
		for (const name of [
			"api.ts",
			"index.ts",
			"workspaceTypes.ts",
			"workspacesApi.ts",
		]) {
			assert.ok(
				workspaceFeature.includes(name),
				`workspace feature must own a public API factory, not an empty tree (missing ${name})`,
			);
		}
	});

	it("Notifications relocates product files after InboxPage removal", () => {
		assert.ok(
			existsSync(join(repoRoot, "client/src/features/notifications/index.ts")),
			"expected features/notifications public API client/src/features/notifications/index.ts",
		);
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/notifications/index.ts")),
			"expected server/src/modules/notifications/index.ts",
		);
		for (const name of [
			"useNotifications.ts",
			"useNotifications.test.ts",
			"NotificationsContext.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/notifications/${name}`)),
				`expected client/src/features/notifications/${name}`,
			);
		}
		for (const path of [
			"client/src/hooks/useNotifications.ts",
			"client/src/hooks/useNotifications.test.ts",
			"client/src/context/NotificationsContext.tsx",
		]) {
			assert.ok(
				!existsSync(join(repoRoot, path)),
				`expected leftover ${path} to be gone`,
			);
		}
		for (const name of [
			"router.ts",
			"router.test.ts",
			"scheduler.ts",
			"scheduler.test.ts",
			"service.ts",
			"service.test.ts",
			"sse.ts",
			"sse.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/notifications/${name}`)),
				`expected server/src/modules/notifications/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/notifications/${name}`)),
				`expected leftover server/src/notifications/${name} to be gone`,
			);
		}
		assert.ok(
			!existsSync(join(repoRoot, "client/src/pages/InboxPage.tsx")),
			"expected client/src/pages/InboxPage.tsx to be removed",
		);
	});

	it("Activity relocates the server router while pages stay in pages", () => {
		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/activity/index.ts")),
			"expected server/src/modules/activity/index.ts",
		);
		for (const name of [
			"activity.ts",
			"activity.unified.test.ts",
			"activity.focus-exclusion.integration.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/activity/${name}`)),
				`expected server/src/modules/activity/${name}`,
			);
			assert.ok(
				!existsSync(join(repoRoot, `server/src/routes/${name}`)),
				`expected leftover server/src/routes/${name} to be gone`,
			);
		}
		for (const page of ["ActivityPage.tsx", "DashboardPage.tsx"]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/pages/${page}`)),
				`expected ${page} to remain under client/src/pages/`,
			);
		}
		assert.deepEqual(
			readdirSync(join(repoRoot, "client/src/features/activity")).sort(),
			["activityApi.ts", "activityTypes.ts", "api.ts", "index.ts"],
			"activity feature must own a public API factory, not an empty tree",
		);
	});

	it("Auth relocates oauth into the auth module and meets the #131 close bar", () => {
		/**
		 * @param {string} dir repo-relative directory; [] when absent.
		 * Dotfiles (e.g. a local .DS_Store) are ignored so the assertions
		 * describe product files, not raw directory state.
		 */
		const listFiles = (dir) => {
			const abs = join(repoRoot, dir);
			if (!existsSync(abs)) return [];
			return readdirSync(abs, { withFileTypes: true }).flatMap((entry) => {
				if (entry.name.startsWith(".")) return [];
				return entry.isDirectory()
					? listFiles(`${dir}/${entry.name}`)
					: [`${dir}/${entry.name}`];
			});
		};

		assert.ok(
			existsSync(join(repoRoot, "server/src/modules/auth/index.ts")),
			"expected server/src/modules/auth/index.ts",
		);
		for (const name of [
			"oauth-bridge.ts",
			"oauth-bridge.test.ts",
			"oauth-bridge.route.test.ts",
			"oauth.ts",
			"oauth.test.ts",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `server/src/modules/auth/${name}`)),
				`expected server/src/modules/auth/${name}`,
			);
		}
		for (const path of [
			"server/src/oauth-bridge.ts",
			"server/src/oauth-bridge.test.ts",
			"server/src/oauth-bridge.route.test.ts",
			"server/src/routes/oauth.ts",
			"server/src/routes/oauth.test.ts",
		]) {
			assert.ok(
				!existsSync(join(repoRoot, path)),
				`expected leftover ${path} to be gone`,
			);
		}
		assert.ok(
			existsSync(join(repoRoot, "server/src/auth.ts")),
			"expected kernel server/src/auth.ts to stay",
		);

		// Every FEATURES name has a public index on at least one side.
		for (const name of FEATURES) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/${name}/index.ts`)) ||
					existsSync(join(repoRoot, `server/src/modules/${name}/index.ts`)),
				`expected features/${name}/index.ts or modules/${name}/index.ts`,
			);
		}
		// Previously server-only names now also own extracted client API factories.
		for (const name of ["workspaces", "activity", "auth"]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/features/${name}/index.ts`)),
				`expected public API for client/src/features/${name}`,
			);
		}

		// Pages stay orchestrators; Dashboard is not a FEATURES name.
		for (const page of [
			"DashboardPage.tsx",
			"AuthPage.tsx",
			"EmailGatePage.tsx",
			"PickUsernamePage.tsx",
		]) {
			assert.ok(
				existsSync(join(repoRoot, `client/src/pages/${page}`)),
				`expected ${page} under client/src/pages/`,
			);
		}
		for (const tree of [
			"client/src/features/dashboard",
			"server/src/modules/dashboard",
		]) {
			assert.ok(!existsSync(join(repoRoot, tree)), `expected no ${tree} tree`);
		}

		// Tracker stubs remain thin re-exports of the tracker feature.
		const stubs = listFiles("client/src/components");
		// 24 since #264 deleted the TrackerTabs stub.
		assert.equal(stubs.length, 24, "expected the 24 documented tracker stubs");
		for (const stub of stubs) {
			assert.ok(
				stub.startsWith("client/src/components/tracker/"),
				`unexpected leftover under components/: ${stub}`,
			);
			const text = readFileSync(join(repoRoot, stub), "utf8");
			assert.ok(
				text.includes("features/tracker"),
				`${stub} must re-export features/tracker`,
			);
			assert.ok(countRawLines(text) <= 10, `${stub} must stay a thin stub`);
		}

		// Legacy type-folders hold no product files.
		for (const dir of [
			"client/src/hooks",
			"client/src/context",
			"client/src/lib",
			"client/src/chat",
			"server/src/agent",
			"server/src/chat",
			"server/src/notifications",
		]) {
			assert.deepEqual(listFiles(dir), [], `expected ${dir} to hold no files`);
		}

		// Only documented kernel files remain under server/src/routes/.
		assert.deepEqual(
			listFiles("server/src/routes").sort(),
			[
				"server/src/routes/cards-identity.integration.helpers.ts",
				"server/src/routes/cards-identity.integration.test.ts",
				"server/src/routes/work-item-member-concurrency.integration.test.ts",
				"server/src/routes/work-item-phase-concurrency.integration.test.ts",
				"server/src/routes/work-item-project-concurrency.integration.test.ts",
				"server/src/routes/work-item-unified.integration.test.ts",
				"server/src/routes/workspaceAccess.test.ts",
			],
			"server/src/routes must hold only documented kernel files",
		);

		assert.equal(LINE_BUDGET_MAX, 300, "LINE_BUDGET_MAX must stay 300");
	});

	it("Auth module relative specifiers all resolve to real files", () => {
		// The dominant relocate risk is a mis-rewritten relative specifier. A wrong
		// depth in a vi.mock path would silently stop the mock from intercepting
		// the real module, so check from/import()/vi.mock specifiers explicitly.
		const authDir = join(repoRoot, "server/src/modules/auth");
		const specifier =
			/(?:\bfrom\s+|\bimport\(\s*|\bvi\.mock\(\s*)["'](\.{1,2}\/[^"']*)["']/g;
		const files = readdirSync(authDir).filter((name) => name.endsWith(".ts"));
		assert.ok(files.length >= 6, "expected the auth module files to exist");

		for (const file of files) {
			const text = readFileSync(join(authDir, file), "utf8");
			const specifiers = [...text.matchAll(specifier)].map((m) => m[1]);
			assert.ok(
				specifiers.length > 0,
				`${file}: expected at least one relative specifier (regex miss?)`,
			);
			for (const spec of specifiers) {
				// NodeNext: an explicit ".js" specifier maps only to a sibling .ts/.tsx
				// file, never to a directory index. Falling back to "/index.ts" here
				// would let "../auth.js" falsely resolve to the auth/ directory itself.
				const base = join(authDir, spec.replace(/\.js$/, ""));
				const candidates = spec.endsWith(".js")
					? [`${base}.ts`, `${base}.tsx`]
					: [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`];
				const resolved = candidates.some((candidate) => existsSync(candidate));
				assert.ok(
					resolved,
					`${file}: relative specifier "${spec}" does not resolve to a file`,
				);
			}
		}
	});
});

describe("Cycle A — stub CLI (integration)", () => {
	it("exits 0, prints pass line, and echoes resolved base-ref and root", () => {
		const result = spawnSync(
			process.execPath,
			[cliScript, "--base-ref", "origin/main", "--root", "."],
			{ cwd: repoRoot, encoding: "utf8" },
		);
		assert.equal(result.status, 0, result.stderr || result.stdout);
		assert.match(result.stdout, /Feature module check passed\./);
		assert.match(result.stdout, /origin\/main/);
		assert.match(result.stdout, /root=\./);
	});

	it("fails loud when merge-base ref is missing (non-fixture root)", () => {
		const result = spawnSync(
			process.execPath,
			[
				cliScript,
				"--base-ref",
				"refs/no/such-ref-feature-modules-129",
				"--root",
				".",
			],
			{ cwd: repoRoot, encoding: "utf8" },
		);
		assert.equal(result.status, 1);
		const combined = `${result.stdout}\n${result.stderr}`;
		assert.match(combined, /FM-RULE-5/);
	});
});

/**
 * @param {string} cwd
 * @param {string[]} args
 */
function git(cwd, args) {
	const result = spawnSync("git", args, { cwd, encoding: "utf8" });
	assert.equal(
		result.status,
		0,
		`git ${args.join(" ")} failed: ${result.stderr}`,
	);
	return result.stdout.trim();
}

/**
 * @param {string} dirPrefix
 * @param {(dir: string) => void} run
 */
function withTempGitRepo(dirPrefix, run) {
	const dir = mkdtempSync(join(tmpdir(), dirPrefix));
	try {
		git(dir, ["init"]);
		git(dir, ["config", "user.email", "fm@test.local"]);
		git(dir, ["config", "user.name", "FM Test"]);
		run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

describe("Cycle Git — real git binary (integration)", () => {
	it("collects name-status from merge-base through real git", () => {
		withTempGitRepo(".tmp-fm-git-", (dir) => {
			writeFileSync(join(dir, "keep.ts"), "// keep\n");
			writeFileSync(join(dir, "modify-me.ts"), "// v1\n");
			writeFileSync(join(dir, "rename-me.ts"), "// rename\n");
			writeFileSync(join(dir, "copy-src.ts"), "// copy\n");
			writeFileSync(join(dir, "delete-me.ts"), "// delete\n");
			writeFileSync(join(dir, "noise.md"), "# doc\n");
			git(dir, ["add", "."]);
			git(dir, ["commit", "-m", "base"]);

			writeFileSync(join(dir, "modify-me.ts"), "// v2\n");
			writeFileSync(join(dir, "brand-new.ts"), "// new\n");
			git(dir, ["mv", "rename-me.ts", "renamed.ts"]);
			writeFileSync(
				join(dir, "copied.ts"),
				readFileSync(join(dir, "copy-src.ts"), "utf8"),
			);
			rmSync(join(dir, "delete-me.ts"));
			git(dir, ["add", "-A"]);
			git(dir, ["commit", "-m", "changes"]);

			const baseRef = git(dir, ["rev-parse", "HEAD~1"]);
			const result = collectGitDiff(dir, baseRef);

			assert.deepEqual(result.new.sort(), ["brand-new.ts"].sort());
			assert.deepEqual(result.modified, ["modify-me.ts"]);
			assert.ok(
				result.renamed.some(
					(r) => r.from === "rename-me.ts" && r.to === "renamed.ts",
				),
			);
			assert.ok(result.deleted.includes("delete-me.ts"));
			assert.ok(
				result.copied.some(
					(c) => c.from === "copy-src.ts" && c.to === "copied.ts",
				),
			);
			assert.equal(result.sourceFiles.length, 4);
			assert.ok(!result.sourceFiles.includes("noise.md"));
		});
	});

	it("fails loud when base ref is missing", () => {
		withTempGitRepo(".tmp-fm-git-miss-", (dir) => {
			writeFileSync(join(dir, "solo.ts"), "// solo\n");
			git(dir, ["add", "solo.ts"]);
			git(dir, ["commit", "-m", "solo"]);

			assert.throws(
				() => collectGitDiff(dir, "refs/no/such-base-fm-129"),
				/FM-RULE-5/,
			);
		});
	});

	it("reports zero source files when HEAD equals merge-base", () => {
		withTempGitRepo(".tmp-fm-git-empty-", (dir) => {
			writeFileSync(join(dir, "only.ts"), "// only\n");
			git(dir, ["add", "only.ts"]);
			git(dir, ["commit", "-m", "only"]);
			const head = git(dir, ["rev-parse", "HEAD"]);

			const result = collectGitDiff(dir, head);
			assert.deepEqual(result.sourceFiles, []);
			assert.deepEqual(result.new, []);
			assert.deepEqual(result.modified, []);
		});
	});
});

describe("Cycle B — shared kernel file exists (unit)", () => {
	it("client/src/shared/index.ts is a valid empty ESM module", () => {
		const sharedIndex = join(repoRoot, "client/src/shared/index.ts");
		assert.ok(existsSync(sharedIndex), "client/src/shared/index.ts must exist");
		const contents = readFileSync(sharedIndex, "utf8").trim();
		assert.equal(contents, "export {};");
	});
});
