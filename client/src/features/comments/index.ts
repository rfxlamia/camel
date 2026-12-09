import { createCommentsApi } from "./commentsApi";

export { CommentsSection } from "./CommentsSection";
export type { CardComment } from "./commentTypes";
// Load transport factories before UI re-exports, which can import the facade.
export { createCommentsApi };
