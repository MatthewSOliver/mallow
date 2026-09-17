import { describe, expect, it } from "vitest";
import { BoardRole } from "@/generated/prisma/client";
import { automaticVersionExpiry, canUseHistory, isCheckpointLabel, isTimelapseDuration, shouldCompactAutomaticVersion } from "@/lib/history-policy";

describe("history policy", () => {
  it("allows owners and editors, but not viewers, to use retained history", () => {
    expect(canUseHistory(BoardRole.OWNER)).toBe(true);
    expect(canUseHistory(BoardRole.EDITOR)).toBe(true);
    expect(canUseHistory(BoardRole.VIEWER)).toBe(false);
  });
  it("retains automatic versions for ninety days and keeps useful checkpoint names", () => {
    expect(automaticVersionExpiry(new Date("2026-01-01T00:00:00.000Z")).toISOString()).toBe("2026-04-01T00:00:00.000Z");
    expect(isCheckpointLabel("Before workshop")).toBe(true);
    expect(isCheckpointLabel("   ")).toBe(false);
  });
  it("compacts duplicate clocks and limits timelapse duration choices", () => {
    expect(shouldCompactAutomaticVersion(42, 42)).toBe(true);
    expect(shouldCompactAutomaticVersion(42, 43)).toBe(false);
    expect(isTimelapseDuration(30)).toBe(true);
    expect(isTimelapseDuration(45)).toBe(false);
  });
});
