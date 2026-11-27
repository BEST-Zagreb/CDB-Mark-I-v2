"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Trash2, UserMinus, UserPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/common/form-dialog";
import { ProjectForm } from "@/app/projects/components/project-form";
import { BlocksWaveLoader } from "@/components/common/blocks-wave-loader";

import { useProjectDetailOperations } from "@/app/projects/[id]/hooks/use-project-detail-operations";
import { useCollaborationsByProject } from "@/hooks/collaborations/use-collaborations";
import { useIsMobile } from "@/hooks/use-mobile";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useProjectResponsible } from "@/app/projects/[id]/hooks/use-project-responsible";

import type { ProjectFormData } from "@/types/project";
import { ProjectDetailsSection } from "@/app/projects/[id]/components/sections/project-details-section";
import { CollaborationsSection } from "@/components/collaborations/collaborations-section";

// NEW: permission + dialog for adding members
import { useIsProjectResponsible } from "./hooks/use-is-project-responsible";
import { AddProjectMembersDialog } from "./components/add-project-members-dialog";
import { RemoveProjectMembersDialog } from "./components/remove-project-members-dialog";
import { useProjectMembers } from "./hooks/use-project-members";

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();

  const rawId = params.id as string;
  const projectId = rawId ? parseInt(rawId) : 0;

  const isMobile = useIsMobile();
  const { isAdmin, isPending: isAdminPending } = useIsAdmin();

  const [addMembersOpen, setAddMembersOpen] = useState(false);
  const [removeMembersOpen, setRemoveMembersOpen] = useState(false);
  const { isResponsible, isPending: isResponsiblePending } =
    useIsProjectResponsible(projectId);

  const canAddMembers = isAdmin || isResponsible;
  const permsPending = isAdminPending || isResponsiblePending;

  // Custom hooks for operations
  const projectOps = useProjectDetailOperations(projectId);
  const { data: collaborations = [] } = useCollaborationsByProject(projectId);
  const { data: projectResponsibleName } = useProjectResponsible(projectId);

  const {
    project,
    isLoadingProject,
    projectError,
    editDialogOpen,
    setEditDialogOpen,
    handleEditProject,
    handleDeleteProject,
    handleSubmitProject,
    isSubmitting: isSubmittingProject,
  } = projectOps;

  useEffect(() => {
    if (isNaN(projectId)) {
      router.push("/projects");
      return;
    }
  }, [projectId, router]);

  // Redirect if project not found
  useEffect(() => {
    if (projectError) {
      router.push("/projects");
    }
  }, [projectError, router]);

  const isSubmitting = isSubmittingProject;
  const membersQuery = useProjectMembers(projectId, isAdmin && editDialogOpen);
  const formReady = !isAdminPending && (!isAdmin || membersQuery.isSuccess);

  // Transform project to ProjectFormData for FormDialog
  const initialFormData: ProjectFormData | undefined = project
    ? {
        name: project.name,
        frGoal: project.frGoal,
        responsibleUserIds: isAdmin
          ? membersQuery.data?.filter((member) => member.role === "Project responsible").map((member) => member.appUserId)
          : undefined,
      }
    : undefined;

  if (isLoadingProject) {
    return <BlocksWaveLoader size={96} className="my-16" />;
  }

  if (!project) {
    return (
      <div className="mx-auto p-4">
        <div className="text-center py-8 text-muted-foreground">
          Project not found
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto p-4">
      <div className="space-y-6">
        <div className="flex justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => router.push("/projects")}
            >
              <ArrowLeft className="size-5" />
            </Button>

            <h1 className="text-3xl font-bold tracking-tight">
              {project.name}
            </h1>
          </div>

          {/* Buttons: visible to admin + responsible */}
          {!permsPending && canAddMembers && (
            <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-4">
              <Button
                onClick={() => setAddMembersOpen(true)}
                size={isMobile ? "icon" : "default"}
              >
                <UserPlus className="size-4" />
                {!isMobile && "Add project members"}
              </Button>

              <Button
                onClick={() => setRemoveMembersOpen(true)}
                size={isMobile ? "icon" : "default"}
              >
                <UserMinus className="size-4" />
                {!isMobile && "Remove members"}
              </Button>

              {isAdmin && (
                <>
                  <Button
                    onClick={handleEditProject}
                    size={isMobile ? "icon" : "default"}
                  >
                    <Pencil className="size-4" />
                    {!isMobile && "Edit project"}
                  </Button>

                  <Button
                    onClick={() => handleDeleteProject(project)}
                    size={isMobile ? "icon" : "default"}
                  >
                    <Trash2 className="size-4" />
                    {!isMobile && "Delete project"}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>

        <ProjectDetailsSection
          project={project}
          collaborations={collaborations}
          projectResponsibleName={projectResponsibleName}
        />

        <CollaborationsSection />
      </div>

      <FormDialog<ProjectFormData>
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        entity="Project"
        initialData={initialFormData}
        onSubmit={handleSubmitProject}
        isLoading={isSubmitting}
        submitDisabled={!formReady}
      >
        {(formProps) => !formReady ? (
          membersQuery.isError ? (
            <div role="alert" className="space-y-2 text-sm">
              <p>Could not load project responsibles.</p>
              <Button type="button" variant="outline" onClick={() => membersQuery.refetch()}>Retry</Button>
            </div>
          ) : <BlocksWaveLoader size={48} className="mx-auto" />
        ) : (
          <ProjectForm
            initialData={formProps.initialData}
            onSubmit={formProps.onSubmit}
            isLoading={formProps.isLoading}
            canManageResponsibles={isAdmin}
          />
        )}
      </FormDialog>

      <AddProjectMembersDialog
        projectId={projectId}
        open={addMembersOpen}
        onOpenChange={setAddMembersOpen}
      />

      <RemoveProjectMembersDialog
        projectId={projectId}
        open={removeMembersOpen}
        onOpenChange={setRemoveMembersOpen}
      />
    </div>
  );
}
