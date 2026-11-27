import { and, eq, inArray, notInArray } from "drizzle-orm";
import { appUsers, projectMembers } from "@/db/schema";
import type { db } from "@/lib/db";
import { RESPONSIBLE_ROLE, TEAM_MEMBER_ROLE } from "@/lib/rbac";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class ProjectResponsiblesError extends Error {}

/** Update responsibilities inside the caller's project transaction. */
export async function setProjectResponsibles(
  tx: Transaction,
  projectId: number,
  userIds: string[]
) {
  if (userIds.length === 0 || new Set(userIds).size !== userIds.length) {
    throw new ProjectResponsiblesError("Select at least one distinct project responsible");
  }

  const existing = await tx
    .select({ appUserId: projectMembers.appUserId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.role, RESPONSIBLE_ROLE)));
  const existingIds = new Set(existing.map((member) => member.appUserId));
  const users = await tx
    .select({ id: appUsers.id, isLocked: appUsers.isLocked })
    .from(appUsers)
    .where(inArray(appUsers.id, userIds));

  // A locked existing responsible may stay assigned, but cannot be newly promoted.
  if (users.length !== userIds.length || users.some((user) => user.isLocked && !existingIds.has(user.id))) {
    throw new ProjectResponsiblesError("Selected project responsibles must be existing, unlocked users");
  }

  // Removing responsibility preserves membership and collaboration assignments.
  await tx.update(projectMembers)
    .set({ role: TEAM_MEMBER_ROLE })
    .where(and(
      eq(projectMembers.projectId, projectId),
      eq(projectMembers.role, RESPONSIBLE_ROLE),
      notInArray(projectMembers.appUserId, userIds)
    ));

  await tx.insert(projectMembers)
    .values(userIds.map((appUserId) => ({ projectId, appUserId, role: RESPONSIBLE_ROLE })))
    .onConflictDoUpdate({
      target: [projectMembers.projectId, projectMembers.appUserId],
      set: { role: RESPONSIBLE_ROLE },
    });
}
