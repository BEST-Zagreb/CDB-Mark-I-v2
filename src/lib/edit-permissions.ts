export type EditPermissions = {
  isAdmin: boolean;
  fullName: string;
  responsibleProjectIds: readonly number[];
  teamMemberProjectIds: readonly number[];
};

export function canEditCollaboration(
  permissions: EditPermissions | null | undefined,
  collaboration: { projectId: number; responsible: string | null }
) {
  if (!permissions) return false;
  return permissions.isAdmin ||
    permissions.responsibleProjectIds.includes(collaboration.projectId) ||
    (permissions.teamMemberProjectIds.includes(collaboration.projectId) &&
      !!permissions.fullName && collaboration.responsible === permissions.fullName);
}
