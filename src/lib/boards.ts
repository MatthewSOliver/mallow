import { createHash, randomBytes } from "node:crypto";
import { BoardRole, type Board } from "@/generated/prisma/client";
import type { Principal } from "@/lib/guest";
import { prisma } from "@/lib/prisma";

export type BoardAccess = { board: Board; role: BoardRole; principal: Principal };
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const slug = () => randomBytes(9).toString("base64url").toLowerCase();

export async function createBoard(principal: Principal, title = "Untitled board") {
  const board = await prisma.board.create({ data: principal.kind === "user" ? {
    slug: slug(), title, ownerUserId: principal.id,
    memberships: { create: { userId: principal.id, role: BoardRole.OWNER } },
  } : {
    slug: slug(), title, ownerGuestId: principal.id,
    guestAccess: { create: { guestIdentityId: principal.id, role: BoardRole.OWNER } },
  } });
  await prisma.boardAuditEvent.create({ data: { boardId: board.id, actorKey: principal.key, action: "board.created" } });
  return board;
}

export async function getBoardAccess(slugValue: string, principal: Principal): Promise<BoardAccess | null> {
  const board = await prisma.board.findUnique({ where: { slug: slugValue } });
  if (!board || board.deletedAt) return null;
  const ban = await prisma.boardBan.findFirst({ where: { boardId: board.id, reinstatedAt: null, ...(principal.kind === "user" ? { userId: principal.id } : { guestIdentityId: principal.id }) } });
  if (ban) return null;
  const access = principal.kind === "user"
    ? await prisma.boardMembership.findUnique({ where: { boardId_userId: { boardId: board.id, userId: principal.id } } })
    : await prisma.guestBoardAccess.findUnique({ where: { boardId_guestIdentityId: { boardId: board.id, guestIdentityId: principal.id } } });
  return access ? { board, role: access.role, principal } : null;
}

export async function getBoardAccessById(boardId: string, principal: Principal) {
  const board = await prisma.board.findUnique({ where: { id: boardId } });
  return board ? getBoardAccess(board.slug, principal) : null;
}

export async function requireOwner(boardId: string, principal: Principal) {
  const board = await prisma.board.findUnique({ where: { id: boardId } });
  if (!board || board.deletedAt) throw new Error("Board not found.");
  const isOwner = principal.kind === "user" ? board.ownerUserId === principal.id : board.ownerGuestId === principal.id;
  if (!isOwner) throw new Error("Only the board owner can do that.");
  return board;
}

/** Owners and editors may change board content and retained board history. */
export async function requireEditor(boardId: string, principal: Principal) {
  const access = await getBoardAccessById(boardId, principal);
  if (!access) throw new Error("Board not found or no longer available.");
  if (access.role === BoardRole.VIEWER) throw new Error("Editors only.");
  return access;
}

export async function updateBoardTitle(boardId: string, principal: Principal, title: string) {
  await requireOwner(boardId, principal);
  return prisma.board.update({ where: { id: boardId }, data: { title: title.trim().slice(0, 120) || "Untitled board" } });
}

export async function createShareLink(boardId: string, principal: Principal, role: BoardRole) {
  await requireOwner(boardId, principal);
  if (role === BoardRole.OWNER) throw new Error("Share links cannot grant ownership.");
  const secret = randomBytes(24).toString("base64url");
  const link = await prisma.boardShareLink.create({ data: { boardId, role, secretHash: hash(secret) } });
  return { id: link.id, token: `${link.id}.${secret}`, role: link.role };
}

export async function redeemGuestLink(token: string, guest: Principal) {
  if (guest.kind !== "guest") throw new Error("Share links are for guests. Invite signed-in collaborators by username.");
  const [id, secret] = token.split(".");
  if (!id || !secret) throw new Error("This share link is invalid.");
  const link = await prisma.boardShareLink.findFirst({ where: { id, secretHash: hash(secret), revokedAt: null }, include: { board: true } });
  if (!link || link.board.deletedAt) throw new Error("This share link is no longer available.");
  const banned = await prisma.boardBan.findFirst({ where: { boardId: link.boardId, guestIdentityId: guest.id, reinstatedAt: null } });
  if (banned) throw new Error("You no longer have access to this board.");
  await prisma.guestBoardAccess.upsert({ where: { boardId_guestIdentityId: { boardId: link.boardId, guestIdentityId: guest.id } }, update: { role: link.role, linkId: link.id }, create: { boardId: link.boardId, guestIdentityId: guest.id, role: link.role, linkId: link.id } });
  return link.board;
}

export async function listBoards(principal: Principal) {
  if (principal.kind === "user") return prisma.board.findMany({ where: { deletedAt: null, memberships: { some: { userId: principal.id } } }, orderBy: { updatedAt: "desc" }, include: { ownerUser: { select: { name: true, image: true } }, memberships: { where: { userId: principal.id }, select: { role: true } } } });
  return prisma.board.findMany({ where: { deletedAt: null, guestAccess: { some: { guestIdentityId: principal.id } } }, orderBy: { updatedAt: "desc" }, include: { guestAccess: { where: { guestIdentityId: principal.id }, select: { role: true } } } });
}

export async function inviteByUsername(boardId: string, principal: Principal, username: string, role: BoardRole) {
  await requireOwner(boardId, principal);
  if (role === BoardRole.OWNER) throw new Error("Transfer ownership instead.");
  const user = await prisma.user.findUnique({ where: { username: username.trim().toLowerCase() } });
  if (!user) throw new Error("No account uses that username.");
  return prisma.boardMembership.upsert({ where: { boardId_userId: { boardId, userId: user.id } }, update: { role }, create: { boardId, userId: user.id, role } });
}

export async function transferOwnership(boardId: string, principal: Principal, recipientUserId: string) {
  const board = await requireOwner(boardId, principal);
  if (principal.kind !== "user") throw new Error("Claim this guest board with an account before transferring ownership.");
  const recipient = await prisma.boardMembership.findUnique({ where: { boardId_userId: { boardId, userId: recipientUserId } } });
  if (!recipient) throw new Error("The new owner must already be a board member.");
  await prisma.$transaction([
    prisma.board.update({ where: { id: board.id }, data: { ownerUserId: recipientUserId, ownerGuestId: null } }),
    prisma.boardMembership.update({ where: { boardId_userId: { boardId, userId: recipientUserId } }, data: { role: BoardRole.OWNER } }),
    prisma.boardMembership.update({ where: { boardId_userId: { boardId, userId: principal.id } }, data: { role: BoardRole.EDITOR } }),
    prisma.boardAuditEvent.create({ data: { boardId, actorKey: principal.key, action: "ownership.transferred", targetKey: `user:${recipientUserId}` } }),
  ]);
}

export async function removeMember(boardId: string, principal: Principal, userId: string, removeContributions: boolean) {
  await requireOwner(boardId, principal);
  const board = await prisma.board.findUnique({ where: { id: boardId } });
  if (!board || board.ownerUserId === userId) throw new Error("Transfer ownership before removing the owner.");
  await prisma.$transaction([
    prisma.boardMembership.deleteMany({ where: { boardId, userId } }),
    prisma.boardBan.upsert({ where: { id: `${boardId}:${userId}` }, update: { reinstatedAt: null }, create: { id: `${boardId}:${userId}`, boardId, userId } }),
    prisma.boardAuditEvent.create({ data: { boardId, actorKey: principal.key, action: removeContributions ? "member.removed-and-contributions-pending" : "member.removed", targetKey: `user:${userId}` } }),
  ]);
}

export async function reinstateMember(boardId: string, principal: Principal, userId: string) {
  await requireOwner(boardId, principal);
  await prisma.boardBan.updateMany({ where: { boardId, userId, reinstatedAt: null }, data: { reinstatedAt: new Date() } });
  await prisma.boardAuditEvent.create({ data: { boardId, actorKey: principal.key, action: "member.reinstated", targetKey: `user:${userId}` } });
}

export async function softDeleteBoard(boardId: string, principal: Principal) {
  await requireOwner(boardId, principal);
  const now = new Date(); const purgeAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return prisma.board.update({ where: { id: boardId }, data: { deletedAt: now, purgeAt } });
}

export async function recoverBoard(boardId: string, principal: Principal) {
  const board = await prisma.board.findUnique({ where: { id: boardId } });
  if (!board || !board.deletedAt || (principal.kind === "user" ? board.ownerUserId !== principal.id : board.ownerGuestId !== principal.id)) throw new Error("Board cannot be recovered.");
  return prisma.board.update({ where: { id: boardId }, data: { deletedAt: null, purgeAt: null } });
}

export async function claimGuestBoards(userId: string, guestId: string) {
  const guestBoards = await prisma.board.findMany({ where: { ownerGuestId: guestId, deletedAt: null }, select: { id: true } });
  await prisma.$transaction([
    prisma.board.updateMany({ where: { ownerGuestId: guestId }, data: { ownerUserId: userId, ownerGuestId: null } }),
    ...guestBoards.map((board) => prisma.boardMembership.upsert({ where: { boardId_userId: { boardId: board.id, userId } }, update: { role: BoardRole.OWNER }, create: { boardId: board.id, userId, role: BoardRole.OWNER } })),
  ]);
  return guestBoards.length;
}

export { BoardRole };
