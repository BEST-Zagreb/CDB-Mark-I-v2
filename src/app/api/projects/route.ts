import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/db/schema";
import { desc, sql } from "drizzle-orm";
import { inArray } from "drizzle-orm";
import { createProjectSchema, type Project } from "@/types/project";
import { checkIsAdmin } from "@/lib/server-auth";
import { getAuthContext, getTeamMemberProjectIds, isResponsibleOnAnyProject } from "@/lib/rbac";
import { ProjectResponsiblesError, setProjectResponsibles } from "@/lib/project-responsibles";

const parseDate = (dateStr: string | null): Date | null => {
  if (!dateStr || dateStr === "null") return null;
  const date = new Date(dateStr);
  return isNaN(date.getTime()) ? null : date;
};

// GET /api/projects - Get all projects
export async function GET(request: NextRequest) {
  try {
    const authRes = await getAuthContext(request);
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: authRes.status });
    }

    const { ctx } = authRes;
    const responsibleAny = ctx.isAdmin
      ? true
      : await isResponsibleOnAnyProject(ctx.userId);

    let whereClause: ReturnType<typeof inArray> | undefined;
    if (!responsibleAny) {
      const teamIds = await getTeamMemberProjectIds(ctx.userId);
      if (teamIds.length === 0) {
        return NextResponse.json([]);
      }
      whereClause = inArray(projects.id, teamIds);
    }

    const results = await db
      .select()
      .from(projects)
      .where(whereClause)
      .orderBy(
        sql`CASE WHEN ${projects.createdAt} IS NULL OR ${projects.createdAt} = 'null' THEN 1 ELSE 0 END`,
        desc(projects.createdAt)
      );

    const formattedProjects: Project[] = results.map((project) => ({
      id: project.id!,
      name: project.name || "",
      frGoal: project.frGoal,
      created_at: parseDate(project.createdAt),
      updated_at: parseDate(project.updatedAt),
    }));

    return NextResponse.json(formattedProjects);
  } catch (error) {
    console.error("Error fetching projects:", error);
    return NextResponse.json(
      { error: "Failed to fetch projects" },
      { status: 500 }
    );
  }
}

// POST /api/projects - Create a new project
export async function POST(request: NextRequest) {
  try {
    // Check if user is an administrator
    const authCheck = await checkIsAdmin(request);
    if (!authCheck.isAdmin) {
      return NextResponse.json(
        { error: authCheck.error || "Unauthorized" },
        { status: 403 }
      );
    }

    const body = await request.json();

    // Accept the previous single-person create payload during client rollouts.
    if (body?.responsibleUserIds === undefined && typeof body?.responsibleUserId === "string") {
      body.responsibleUserIds = [body.responsibleUserId];
    }
    const validatedData = createProjectSchema.parse(body);

    const now = new Date().toISOString();

    const newProject = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(projects)
        .values({
          name: validatedData.name,
          frGoal: validatedData.frGoal ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!inserted || inserted.length === 0) {
        throw new Error("Failed to create project");
      }

      const project = inserted[0];

      await setProjectResponsibles(tx, project.id, validatedData.responsibleUserIds);

      return project;
    });

    const formattedProject: Project = {
      id: newProject.id!,
      name: newProject.name || "",
      frGoal: newProject.frGoal,
      created_at: parseDate(newProject.createdAt),
      updated_at: parseDate(newProject.updatedAt),
    };

    return NextResponse.json(formattedProject, { status: 201 });
  } catch (error) {
    if (error instanceof ProjectResponsiblesError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Error creating project:", error);

    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Invalid project data", details: error },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Failed to create project" },
      { status: 500 }
    );
  }
}
