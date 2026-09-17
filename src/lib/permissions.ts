import { BoardRole } from "@/generated/prisma/client";

export const canEditCanvas = (role: BoardRole) => role === BoardRole.OWNER || role === BoardRole.EDITOR;
export const canComment = canEditCanvas;
export const canVote = (_role: BoardRole) => true;
export const canManageBoard = (role: BoardRole) => role === BoardRole.OWNER;
export const recoveryDeadline = (deletedAt: Date) => new Date(deletedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
