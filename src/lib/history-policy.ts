import { BoardRole } from "@/generated/prisma/client";

export const HISTORY_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
export const EXPORT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const TIMELAPSE_DURATIONS = [15, 30, 60] as const;

export const canUseHistory = (role: BoardRole) => role === BoardRole.OWNER || role === BoardRole.EDITOR;
export const automaticVersionExpiry = (from = new Date()) => new Date(from.getTime() + HISTORY_RETENTION_MS);
export const isCheckpointLabel = (label: string) => Boolean(label.trim()) && label.trim().length <= 100;
export const shouldCompactAutomaticVersion = (latestClock: number | undefined, nextClock: number) => latestClock === nextClock;
export const isTimelapseDuration = (value: number): value is (typeof TIMELAPSE_DURATIONS)[number] => TIMELAPSE_DURATIONS.includes(value as (typeof TIMELAPSE_DURATIONS)[number]);
