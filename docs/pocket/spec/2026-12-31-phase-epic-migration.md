# Phase to Epic migration (#633, increment 2)

`make db-migrate` turns every row of `tracker_phases` into one Epic of the same project and puts its Tasks in that Epic. The code is the `phases_to_epics` block at the end of `server/src/db/schema.sql`. `tracker_phase_epics` keeps which Epic came from which Phase, plus the subtitle and the source milestone, which an Epic has no field for.

**Deploy it together with increment 3.** Until then the app shows both the Phases and their Epics, and later Phase edits do not reach the Epics.

## What it does

- Copies the name, dates, order, completion date and reason. A completed Phase becomes a Done Epic, also with open Tasks. Any other Phase becomes a Planned Epic.
- Changes only `epic_id` on Tasks. Phases, `phase_id` and baselines stay as they are until #637. No activity is recorded.
- Puts the Epic of a deleted Phase in Trash. One that was deleted with its project comes back with that project.
- Migrates each Phase once, so a later run changes nothing for it.

## When it stops

The whole migration rolls back when a live Task already has an Epic of its own, or has a Phase of another project. The message starts with `phase-epics:` and names each Task as `<workspace> #<key number>`. Clear the Epic or the Phase of those Tasks, then run it again.

It also stops when a completed Phase has a canceled Task with open Subtasks, because an Epic cannot be Done in that state. Finish or cancel those Subtasks first.

Work of an archived project is read-only, so bring the project back before you fix its Tasks, and archive it again after the run.

A Task in Trash, or in a deleted Phase, does not stop it, because it often cannot be edited. It keeps what it has. The `phase-epics:` notice counts the Tasks that were left as they were.

## Limits until increment 3

- A Task added to an already migrated Phase gets no Epic.
- A Task moved from a migrated Phase to a new one keeps the Epic of the first.
- A new Phase that holds a Task with an Epic somebody chose stops the next run.
- The mapped card may since have been converted, moved to another project or deleted. Code that reads the mapping must not assume an Epic of the Phase's project.

## Trash

- The Epic of a Phase deleted more than 30 days ago is due for the purge at once. With `TRASH_PURGE=on` the next purge removes its title, completion reason and the copied subtitle. The Phase keeps its own until #637.
- When an open Subtask in Trash belongs to a canceled Task of a Done Epic, reopen that Epic before restoring the Subtask.

## Before the deploy

Take a backup and check that it can be read:

```sh
docker exec camel-db sh -c 'pg_dump -U $POSTGRES_USER -d $POSTGRES_DB -Fc' > camel-before-phase-epics.dump
pg_restore --list camel-before-phase-epics.dump | head
```

## Recovery

A failed run needs none: it is one transaction.

After a successful run, prefer restoring the backup together with the previous release. That loses everything written since the backup.

To keep newer work, stop the server and undo only the migration. This deletes the migrated Epics with their comments and activity, and takes every Task out of them, including Tasks somebody added later. Phases and `phase_id` were never changed. Release the previous version as well, or the next deploy migrates the Phases again. Key numbers of the deleted Epics are not used again.

```sql
BEGIN;
SELECT set_config('camel.archived_write', 'on', true);
UPDATE cards SET epic_id = NULL
WHERE epic_id IN (SELECT epic_id FROM tracker_phase_epics);
DELETE FROM cards
WHERE item_type = 'epic' AND id IN (SELECT epic_id FROM tracker_phase_epics);
-- Lists Epics that were converted to another type and therefore stay.
SELECT c.id, c.key_number, c.item_type
FROM tracker_phase_epics AS m JOIN cards AS c ON c.id = m.epic_id;
DROP TABLE tracker_phase_epics;
DROP TRIGGER purge_phase_subtitle ON cards;
DROP TRIGGER purge_phase_subtitle ON tracker_projects;
DROP FUNCTION purge_phase_subtitle();
COMMIT;
```
