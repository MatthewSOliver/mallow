import { describe, expect, it } from "vitest";
import { BoardRole } from "@/generated/prisma/client";
import { canComment, canEditCanvas, canManageBoard, canVote, recoveryDeadline } from "@/lib/permissions";

describe("board permission policy", () => {
  it("limits canvas edits and management to their intended roles", () => {
    expect(canEditCanvas(BoardRole.OWNER)).toBe(true);
    expect(canEditCanvas(BoardRole.EDITOR)).toBe(true);
    expect(canEditCanvas(BoardRole.VIEWER)).toBe(false);
    expect(canManageBoard(BoardRole.OWNER)).toBe(true);
    expect(canManageBoard(BoardRole.EDITOR)).toBe(false);
    expect(canComment(BoardRole.VIEWER)).toBe(false);
  });
  it("lets every participant vote during an active round", () => {
    expect(canVote(BoardRole.OWNER)).toBe(true);
    expect(canVote(BoardRole.EDITOR)).toBe(true);
    expect(canVote(BoardRole.VIEWER)).toBe(true);
  });
  it("sets the recovery deadline exactly thirty days after deletion", () => {
    expect(recoveryDeadline(new Date("2026-01-01T00:00:00.000Z")).toISOString()).toBe("2026-01-31T00:00:00.000Z");
  });
});
