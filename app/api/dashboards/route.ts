import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createDashboardSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  widgets: z.array(z.object({
    title: z.string(),
    query: z.string(),
    sql: z.string().optional(),
    result: z.string(), // JSON string
    visualizationType: z.enum(["table", "bar_chart", "pie_chart", "text"]),
    position: z.number(),
    size: z.string(), // JSON string for col/row span
    notes: z.string().nullable().optional(), // Optional notes for the widget
    visibleColumns: z.string().nullable().optional(), // JSON string array of visible column names
    columnOrder: z.string().nullable().optional(), // JSON string array of column order
    sortState: z.string().nullable().optional(), // JSON string of sort state
  })),
});

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const dashboards = await prisma.dashboard.findMany({
      where: {
        userId: (session.user as any).id,
      },
      include: {
        widgets: {
          orderBy: { position: "asc" },
        },
      },
      orderBy: {
        updatedAt: "desc",
      },
    });

    return NextResponse.json({ dashboards });
  } catch (error) {
    console.error("List dashboards error:", error);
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
    const { title, description, widgets } = createDashboardSchema.parse(body);

    console.log('[API] Creating dashboard with widgets:', widgets.map((w: any) => ({ title: w.title, hasNotes: !!w.notes, notes: w.notes?.substring(0, 50) })));

    const dashboard = await prisma.dashboard.create({
      data: {
        userId: (session.user as any).id,
        title,
        description: description || null,
        widgets: {
          create: widgets,
        },
      },
      include: {
        widgets: true,
      },
    });

    return NextResponse.json({ dashboard }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Create dashboard error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

