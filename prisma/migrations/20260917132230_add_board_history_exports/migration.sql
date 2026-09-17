-- CreateEnum
CREATE TYPE "BoardVersionKind" AS ENUM ('AUTO', 'CHECKPOINT', 'RESTORE');

-- CreateEnum
CREATE TYPE "ExportKind" AS ENUM ('PDF', 'PPTX_FIDELITY', 'PPTX_EDITABLE', 'TIMELAPSE_MP4');

-- CreateEnum
CREATE TYPE "ExportStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELED');

-- AlterTable
ALTER TABLE "Board" ADD COLUMN     "captureCursors" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "BoardVersion" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "kind" "BoardVersionKind" NOT NULL,
    "label" TEXT,
    "snapshotKey" TEXT NOT NULL,
    "documentClock" INTEGER NOT NULL DEFAULT 0,
    "byteSize" INTEGER,
    "actorKey" TEXT NOT NULL,
    "sourceVersionId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardReplayEvent" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "actorKey" TEXT,
    "kind" TEXT NOT NULL,
    "objectKey" TEXT,
    "documentClock" INTEGER NOT NULL DEFAULT 0,
    "cursorCaptured" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardReplayEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExportJob" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "versionId" TEXT,
    "kind" "ExportKind" NOT NULL,
    "status" "ExportStatus" NOT NULL DEFAULT 'QUEUED',
    "includeCursors" BOOLEAN NOT NULL DEFAULT false,
    "timelapseSeconds" INTEGER,
    "requestedByKey" TEXT NOT NULL,
    "sourceSnapshotKey" TEXT NOT NULL,
    "resultKey" TEXT,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExportJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BoardVersion_boardId_createdAt_idx" ON "BoardVersion"("boardId", "createdAt");

-- CreateIndex
CREATE INDEX "BoardVersion_expiresAt_idx" ON "BoardVersion"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "BoardVersion_boardId_sequence_key" ON "BoardVersion"("boardId", "sequence");

-- CreateIndex
CREATE INDEX "BoardReplayEvent_boardId_createdAt_idx" ON "BoardReplayEvent"("boardId", "createdAt");

-- CreateIndex
CREATE INDEX "BoardReplayEvent_expiresAt_idx" ON "BoardReplayEvent"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "BoardReplayEvent_boardId_sequence_key" ON "BoardReplayEvent"("boardId", "sequence");

-- CreateIndex
CREATE INDEX "ExportJob_boardId_createdAt_idx" ON "ExportJob"("boardId", "createdAt");

-- CreateIndex
CREATE INDEX "ExportJob_status_createdAt_idx" ON "ExportJob"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ExportJob_expiresAt_idx" ON "ExportJob"("expiresAt");

-- AddForeignKey
ALTER TABLE "BoardVersion" ADD CONSTRAINT "BoardVersion_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardVersion" ADD CONSTRAINT "BoardVersion_sourceVersionId_fkey" FOREIGN KEY ("sourceVersionId") REFERENCES "BoardVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardReplayEvent" ADD CONSTRAINT "BoardReplayEvent_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExportJob" ADD CONSTRAINT "ExportJob_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExportJob" ADD CONSTRAINT "ExportJob_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "BoardVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
