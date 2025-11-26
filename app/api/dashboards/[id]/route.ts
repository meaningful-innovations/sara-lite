import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const updateDashboardSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  widgets: z.array(z.object({
    id: z.string().optional(),
    title: z.string(),
    query: z.string(),
    sql: z.string().optional(),
    result: z.string(),
    visualizationType: z.enum(["table", "bar_chart", "pie_chart", "text"]),
    position: z.number(),
    size: z.string(),
    notes: z.string().nullable().optional(), // Optional notes for the widget
    visibleColumns: z.string().nullable().optional(), // JSON string array of visible column names
    columnOrder: z.string().nullable().optional(), // JSON string array of column order
    sortState: z.string().nullable().optional(), // JSON string of sort state
  })).optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const dashboard = await prisma.dashboard.findFirst({
      where: {
        id,
        userId: (session.user as any).id,
      },
      include: {
        widgets: {
          orderBy: { position: "asc" },
        },
      },
    });

    if (!dashboard) {
      return NextResponse.json(
        { error: "Dashboard not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ dashboard });
  } catch (error) {
    console.error("Get dashboard error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { title, description, widgets } = updateDashboardSchema.parse(body);

    // Verify ownership
    const existing = await prisma.dashboard.findFirst({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Dashboard not found" },
        { status: 404 }
      );
    }

    // Update dashboard
    const updateData: any = {};
    if (title) updateData.title = title;
    if (description !== undefined) updateData.description = description;

    const dashboard = await prisma.dashboard.update({
      where: { id },
      data: updateData,
      include: {
        widgets: true,
      },
    });

    // Update widgets if provided
    if (widgets) {
      // Delete existing widgets
      await prisma.dashboardWidget.deleteMany({
        where: { dashboardId: id },
      });

      // Create new widgets
      console.log('[API] Updating dashboard with widgets:', widgets.map((w: any) => ({ title: w.title, hasNotes: !!w.notes, notes: w.notes?.substring(0, 50) })));
      await prisma.dashboardWidget.createMany({
        data: widgets.map((w) => ({
          dashboardId: id,
          ...w,
        })),
      });
    }

    // Fetch updated dashboard
    const updatedDashboard = await prisma.dashboard.findUnique({
      where: { id },
      include: {
        widgets: {
          orderBy: { position: "asc" },
        },
      },
    });

    return NextResponse.json({ dashboard: updatedDashboard });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Update dashboard error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    await prisma.dashboard.deleteMany({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete dashboard error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

