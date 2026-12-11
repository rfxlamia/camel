import { createCommentsApi } from "./commentsApi";

export { CommentComposer } from "./CommentComposer";
export { CommentItem } from "./CommentItem";
export { CommentsSection } from "./CommentsSection";
export type { CardComment } from "./commentTypes";
export { useCommentPost, useWorkspaceMembers } from "./useCommentPost";
// Load transport factories before UI re-exports, which can import the facade.
export { createCommentsApi };
