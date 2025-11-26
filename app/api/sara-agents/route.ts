import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createAgentSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  savedQueryId: z.string().optional(),
  queryText: z.string().optional(),
  dataSourceId: z.string().min(1),
  dataSourceType: z.string().min(1),
  frequency: z.enum(["daily", "weekly", "monthly"]).or(z.string()),
  outputType: z.enum(["TABLE", "BAR_CHART", "PIE_CHART"]),
  notifyOnRun: z.boolean().default(false),
  notifyEmail: z.string().email().optional().or(z.literal("")),
  enabled: z.boolean().default(true),
}).transform((data) => ({
  ...data,
  // Convert empty strings to undefined for optional fields
  description: data.description || undefined,
  savedQueryId: data.savedQueryId || undefined,
  queryText: data.queryText || undefined,
  notifyEmail: data.notifyEmail || undefined,
}));

const updateAgentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  savedQueryId: z.string().optional(),
  queryText: z.string().optional(),
  dataSourceId: z.string().optional(),
  dataSourceType: z.string().optional(),
  frequency: z.enum(["daily", "weekly", "monthly"]).or(z.string()).optional(),
  outputType: z.enum(["TABLE", "BAR_CHART", "PIE_CHART"]).optional(),
  notifyOnRun: z.boolean().optional(),
  notifyEmail: z.string().email().optional().nullable().or(z.literal("")),
  enabled: z.boolean().optional(),
}).transform((data) => ({
  ...data,
  // Convert empty strings to undefined for optional fields
  notifyEmail: data.notifyEmail || undefined,
}));

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const agents = await prisma.saraAgent.findMany({
      where: {
        userId: (session.user as any).id,
      },
      include: {
        runs: {
          orderBy: { ranAt: "desc" },
          take: 1, // Include only the most recent run
        },
      },
      orderBy: {
        updatedAt: "desc",
      },
    });

    return NextResponse.json({ agents });
  } catch (error) {
    console.error("List SARA agents error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const validatedData = createAgentSchema.parse(body);

    // Verify data source ownership
    const dataSource = await prisma.dataSource.findFirst({
      where: {
        id: validatedData.dataSourceId,
        userId: (session.user as any).id,
      },
    });

    if (!dataSource) {
      return NextResponse.json(
        { error: "Data source not found or access denied" },
        { status: 404 }
      );
    }

    // If savedQueryId is provided, verify ownership
    if (validatedData.savedQueryId) {
      const savedQuery = await prisma.starredQuery.findFirst({
        where: {
          id: validatedData.savedQueryId,
          userId: (session.user as any).id,
        },
      });

      if (!savedQuery) {
        return NextResponse.json(
          { error: "Saved query not found or access denied" },
          { status: 404 }
        );
      }
    }

    // If notifyOnRun is true and no email provided, use user's email
    let notifyEmail = validatedData.notifyEmail;
    if (validatedData.notifyOnRun && !notifyEmail && session.user.email) {
      notifyEmail = session.user.email;
    }

    const agent = await prisma.saraAgent.create({
      data: {
        userId: (session.user as any).id,
        name: validatedData.name,
        description: validatedData.description || null,
        savedQueryId: validatedData.savedQueryId || null,
        queryText: validatedData.queryText || null,
        dataSourceId: validatedData.dataSourceId,
        dataSourceType: validatedData.dataSourceType,
        frequency: validatedData.frequency,
        outputType: validatedData.outputType,
        notifyOnRun: validatedData.notifyOnRun,
        notifyEmail: notifyEmail || null,
        enabled: validatedData.enabled,
      },
    });

    return NextResponse.json({ agent }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Create SARA agent error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const validatedData = updateAgentSchema.parse(body);

    // Verify agent ownership
    const existingAgent = await prisma.saraAgent.findFirst({
      where: {
        id: validatedData.id,
        userId: (session.user as any).id,
      },
    });

    if (!existingAgent) {
      return NextResponse.json(
        { error: "Agent not found or access denied" },
        { status: 404 }
      );
    }

    // If dataSourceId is being updated, verify ownership
    if (validatedData.dataSourceId) {
      const dataSource = await prisma.dataSource.findFirst({
        where: {
          id: validatedData.dataSourceId,
          userId: (session.user as any).id,
        },
      });

      if (!dataSource) {
        return NextResponse.json(
          { error: "Data source not found or access denied" },
          { status: 404 }
        );
      }
    }

    // If savedQueryId is being updated, verify ownership
    if (validatedData.savedQueryId) {
      const savedQuery = await prisma.starredQuery.findFirst({
        where: {
          id: validatedData.savedQueryId,
          userId: (session.user as any).id,
        },
      });

      if (!savedQuery) {
        return NextResponse.json(
          { error: "Saved query not found or access denied" },
          { status: 404 }
        );
      }
    }

    // Build update data object
    const updateData: any = {};
    if (validatedData.name !== undefined) updateData.name = validatedData.name;
    if (validatedData.description !== undefined) updateData.description = validatedData.description;
    if (validatedData.savedQueryId !== undefined) updateData.savedQueryId = validatedData.savedQueryId;
    if (validatedData.queryText !== undefined) updateData.queryText = validatedData.queryText;
    if (validatedData.dataSourceId !== undefined) updateData.dataSourceId = validatedData.dataSourceId;
    if (validatedData.dataSourceType !== undefined) updateData.dataSourceType = validatedData.dataSourceType;
    if (validatedData.frequency !== undefined) updateData.frequency = validatedData.frequency;
    if (validatedData.outputType !== undefined) updateData.outputType = validatedData.outputType;
    if (validatedData.notifyOnRun !== undefined) updateData.notifyOnRun = validatedData.notifyOnRun;
    if (validatedData.notifyEmail !== undefined) updateData.notifyEmail = validatedData.notifyEmail;
    if (validatedData.enabled !== undefined) updateData.enabled = validatedData.enabled;

    const agent = await prisma.saraAgent.update({
      where: { id: validatedData.id },
      data: updateData,
    });

    return NextResponse.json({ agent });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Update SARA agent error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Agent ID required" },
        { status: 400 }
      );
    }

    // Verify agent ownership and delete
    const deleted = await prisma.saraAgent.deleteMany({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    if (deleted.count === 0) {
      return NextResponse.json(
        { error: "Agent not found or access denied" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete SARA agent error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

