/**
 * Client mirrors of the server create limits, so the form stops the user
 * before a 400. Server sources: `MAX_LENGTHS.cardDescription`
 * (server/src/validators/input-length.ts) and `CHECKLIST_ITEM_TITLE_MAX` /
 * `CREATE_CHECKLIST_MAX_ITEMS` (server/src/lib/checklist-items.ts).
 */
export const CARD_DESCRIPTION_MAX_LENGTH = 10000;
export const CHECKLIST_ITEM_TITLE_MAX = 500;
export const CREATE_CHECKLIST_MAX_ITEMS = 50;
