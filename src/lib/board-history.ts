import { BoardVersionKind, ExportKind, ExportStatus } from "@/generated/prisma/client";
import { requireEditor, requireOwner } from "@/lib/boards";
import type { Principal } from "@/lib/guest";
import { prisma } from "@/lib/prisma";

const AUTOMATIC_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const EXPORT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

type WorkerSnapshot = { snapshotKey: string; documentClock?: number; byteSize?: number };

function workerUrl(path: string) {
  const base = process.env.COLLABORATION_WORKER_URL;
  if (!base || !process.env.COLLABORATION_WORKER_SECRET) throw new Error("Collaboration history service is not configured.");
  return new URL(path, base).toString();
}

export async function callHistoryWorker<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(workerUrl(path), {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "x-mallow-internal": process.env.COLLABORATION_WORKER_SECRET! },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The collaboration service could not complete that request.");
  return result as T;
}

export async function getExportSource(boardId: string, snapshotKey: string) {
  return callHistoryWorker<unknown>(`/internal/boards/${boardId}/history/source`, { snapshotKey });
}

async function nextSequence(boardId: string) {
  const latest = await prisma.boardVersion.findFirst({ where: { boardId }, orderBy: { sequence: "desc" }, select: { sequence: true } });
  return (latest?.sequence ?? 0) + 1;
}

export async function createCheckpoint(boardId: string, principal: Principal, label: string) {
  await requireEditor(boardId, principal);
  const cleanLabel = label.trim().slice(0, 100);
  if (!cleanLabel) throw new Error("Give this checkpoint a name.");
  const snapshot = await callHistoryWorker<WorkerSnapshot>(`/internal/boards/${boardId}/history/snapshot`, { reason: "checkpoint" });
  return prisma.$transaction(async (tx) => {
    const latest = await tx.boardVersion.findFirst({ where: { boardId }, orderBy: { sequence: "desc" }, select: { sequence: true } });
    const version = await tx.boardVersion.create({ data: {
      boardId, sequence: (latest?.sequence ?? 0) + 1, kind: BoardVersionKind.CHECKPOINT, label: cleanLabel,
      snapshotKey: snapshot.snapshotKey, documentClock: snapshot.documentClock ?? 0, byteSize: snapshot.byteSize, actorKey: principal.key,
    } });
    await tx.boardAuditEvent.create({ data: { boardId, actorKey: principal.key, action: "history.checkpoint.created", details: { versionId: version.id, label: cleanLabel } } });
    return version;
  });
}

export async function restoreVersion(boardId: string, versionId: string, principal: Principal) {
  await requireEditor(boardId, principal);
  const source = await prisma.boardVersion.findFirst({ where: { id: versionId, boardId } });
  if (!source) throw new Error("That version is no longer available.");
  const restored = await callHistoryWorker<WorkerSnapshot>(`/internal/boards/${boardId}/history/restore`, { snapshotKey: source.snapshotKey });
  return prisma.$transaction(async (tx) => {
    const latest = await tx.boardVersion.findFirst({ where: { boardId }, orderBy: { sequence: "desc" }, select: { sequence: true } });
    const version = await tx.boardVersion.create({ data: {
      boardId, sequence: (latest?.sequence ?? 0) + 1, kind: BoardVersionKind.RESTORE, label: `Restored ${source.label ?? `version ${source.sequence}`}`,
      snapshotKey: restored.snapshotKey, documentClock: restored.documentClock ?? source.documentClock, byteSize: restored.byteSize,
      actorKey: principal.key, sourceVersionId: source.id,
    } });
    await tx.boardAuditEvent.create({ data: { boardId, actorKey: principal.key, action: "history.version.restored", details: { versionId: version.id, sourceVersionId: source.id } } });
    return version;
  });
}

export async function setCursorCapture(boardId: string, principal: Principal, enabled: boolean) {
  await requireOwner(boardId, principal);
  const board = await prisma.board.update({ where: { id: boardId }, data: { captureCursors: enabled } });
  await callHistoryWorker(`/internal/boards/${boardId}/history/cursor-capture`, { enabled });
  await prisma.boardAuditEvent.create({ data: { boardId, actorKey: principal.key, action: "history.cursor-capture.updated", details: { enabled } } });
  return board.captureCursors;
}

/** Called only by the collaboration worker. Cursor events are never accepted from browsers. */
export async function recordReplayEvent(input: { boardId: string; objectKey: string; documentClock?: number; actorKey?: string; cursorCaptured?: boolean }) {
  const board = await prisma.board.findUnique({ where: { id: input.boardId }, select: { id: true, deletedAt: true } });
  if (!board || board.deletedAt) return null;
  return prisma.$transaction(async (tx) => {
    const previous = await tx.boardReplayEvent.findFirst({ where: { boardId: input.boardId }, orderBy: { sequence: "desc" }, select: { sequence: true } });
    return tx.boardReplayEvent.create({ data: {
      boardId: input.boardId, sequence: (previous?.sequence ?? 0) + 1, actorKey: input.actorKey, kind: "sync-message", objectKey: input.objectKey,
      documentClock: input.documentClock ?? 0, cursorCaptured: Boolean(input.cursorCaptured), expiresAt: new Date(Date.now() + AUTOMATIC_RETENTION_MS),
    } });
  });
}

export async function listHistory(boardId: string, principal: Principal) {
  const access = await requireEditor(boardId, principal);
  const [versions, exports] = await Promise.all([
    prisma.boardVersion.findMany({ where: { boardId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, orderBy: { sequence: "desc" }, take: 100 }),
    prisma.exportJob.findMany({ where: { boardId }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  return { role: access.role, captureCursors: access.board.captureCursors, versions, exports };
}

export async function queueExport(boardId: string, principal: Principal, options: { kind: ExportKind; versionId?: string; includeCursors?: boolean; timelapseSeconds?: number }) {
  const access = await requireEditor(boardId, principal);
  const version = options.versionId ? await prisma.boardVersion.findFirst({ where: { id: options.versionId, boardId } }) : null;
  if (options.versionId && !version) throw new Error("That version is no longer available.");
  if (options.includeCursors && (!access.board.captureCursors || options.kind !== ExportKind.TIMELAPSE_MP4)) throw new Error("Cursor paths are unavailable for this export.");
  const snapshot = version ?? await callHistoryWorker<WorkerSnapshot>(`/internal/boards/${boardId}/history/snapshot`, { reason: "export" });
  const seconds = options.kind === ExportKind.TIMELAPSE_MP4 ? (options.timelapseSeconds ?? 30) : undefined;
  if (seconds && ![15, 30, 60].includes(seconds)) throw new Error("Timelapses must be 15, 30, or 60 seconds.");
  const job = await prisma.exportJob.create({ data: {
    boardId, versionId: version?.id, kind: options.kind, includeCursors: Boolean(options.includeCursors), timelapseSeconds: seconds,
    requestedByKey: principal.key, sourceSnapshotKey: version?.snapshotKey ?? snapshot.snapshotKey,
    expiresAt: new Date(Date.now() + EXPORT_RETENTION_MS),
  } });
  await prisma.boardAuditEvent.create({ data: { boardId, actorKey: principal.key, action: "export.queued", details: { jobId: job.id, kind: job.kind, versionId: version?.id } } });
  return job;
}

/** Called only by the collaboration worker after it stored an automatic snapshot. */
export async function recordAutomaticVersion(input: { boardId: string; snapshotKey: string; documentClock?: number; byteSize?: number; actorKey?: string }) {
  const board = await prisma.board.findUnique({ where: { id: input.boardId }, select: { id: true, deletedAt: true } });
  if (!board || board.deletedAt) return null;
  const newest = await prisma.boardVersion.findFirst({ where: { boardId: input.boardId, kind: BoardVersionKind.AUTO }, orderBy: { createdAt: "desc" } });
  // A worker retry or an idle batch with the same document clock is not a new version.
  if (newest?.documentClock === (input.documentClock ?? 0)) return newest;
  return prisma.$transaction(async (tx) => tx.boardVersion.create({ data: {
    boardId: input.boardId, sequence: await nextSequence(input.boardId), kind: BoardVersionKind.AUTO, snapshotKey: input.snapshotKey,
    documentClock: input.documentClock ?? 0, byteSize: input.byteSize, actorKey: input.actorKey ?? "system:sync",
    expiresAt: new Date(Date.now() + AUTOMATIC_RETENTION_MS),
  } }));
}

export async function expireHistory() {
  const now = new Date();
  const [expiredVersions, expiredReplayEvents, expiredExports] = await Promise.all([
    prisma.boardVersion.findMany({ where: { expiresAt: { lte: now } }, select: { snapshotKey: true } }),
    prisma.boardReplayEvent.findMany({ where: { expiresAt: { lte: now } }, select: { objectKey: true } }),
    prisma.exportJob.findMany({ where: { expiresAt: { lte: now }, status: { in: [ExportStatus.COMPLETED, ExportStatus.FAILED, ExportStatus.CANCELED] } }, select: { resultKey: true } }),
  ]);
  const [versions, replayEvents, exports] = await prisma.$transaction([
    prisma.boardVersion.deleteMany({ where: { expiresAt: { lte: now } } }),
    prisma.boardReplayEvent.deleteMany({ where: { expiresAt: { lte: now } } }),
    prisma.exportJob.deleteMany({ where: { expiresAt: { lte: now }, status: { in: [ExportStatus.COMPLETED, ExportStatus.FAILED, ExportStatus.CANCELED] } } }),
  ]);
  const keys = [...expiredVersions.map((item) => item.snapshotKey), ...expiredReplayEvents.map((item) => item.objectKey), ...expiredExports.map((item) => item.resultKey)].filter((key): key is string => Boolean(key));
  if (keys.length && process.env.COLLABORATION_WORKER_URL && process.env.COLLABORATION_WORKER_SECRET) await fetch(new URL("/internal/objects", process.env.COLLABORATION_WORKER_URL), { method: "DELETE", headers: { "Content-Type": "application/json", "x-mallow-internal": process.env.COLLABORATION_WORKER_SECRET }, body: JSON.stringify({ keys }) });
  return { versions: versions.count, replayEvents: replayEvents.count, exports: exports.count };
}
