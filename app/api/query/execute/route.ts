import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { executeQuery, formatForVisualization } from "@/lib/query-engine";
import { z } from "zod";

const executeQuerySchema = z.object({
  dataSourceId: z.string(),
  query: z.string().min(1),
  conversationId: z.string().nullable().optional(),
  outputType: z.enum(["natural_language", "table", "bar_chart", "pie_chart"]).default("natural_language"),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    console.log("Query request body:", body);
    const { dataSourceId, query, conversationId, outputType } = executeQuerySchema.parse(body);

    // Verify data source ownership
    const dataSource = await prisma.dataSource.findFirst({
      where: {
        id: dataSourceId,
        userId: (session.user as any).id,
      },
    });

    if (!dataSource) {
      return NextResponse.json(
        { error: "Data source not found or access denied" },
        { status: 404 }
      );
    }

    // Execute query
    const result = await executeQuery({
      dataSourceId,
      query,
      conversationId: conversationId || undefined,
      outputType,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error },
        { status: 400 }
      );
    }

    // Format data for visualization if needed
    let visualizationData = null;
    if (outputType === "bar_chart" || outputType === "pie_chart") {
      visualizationData = await formatForVisualization(
        result.data || [],
        outputType
      );
    }

    // Save message to conversation
    let savedConversationId = conversationId || null;
    if (!savedConversationId) {
      // Create new conversation
      const conversation = await prisma.conversation.create({
        data: {
          userId: (session.user as any).id,
          dataSourceId,
          title: query.substring(0, 100),
        },
      });
      savedConversationId = conversation.id;
    }

    // Save user message
    await prisma.message.create({
      data: {
        conversationId: savedConversationId,
        role: "user",
        content: query,
        query,
      },
    });

    // Save assistant message
    await prisma.message.create({
      data: {
        conversationId: savedConversationId,
        role: "assistant",
        content: result.summary || "",
        sql: result.sql,
        result: JSON.stringify(result.data),
        outputType,
      },
    });

    return NextResponse.json({
      conversationId: savedConversationId,
      query,
      summary: result.summary,
      sql: result.sql,
      data: result.data,
      visualizationData,
      outputType,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error("Validation error:", error);
      const errorMessage = error.issues && error.issues.length > 0
        ? error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')
        : 'Invalid input format';
      return NextResponse.json(
        { error: `Invalid input: ${errorMessage}`, details: error.issues || [] },
        { status: 400 }
      );
    }

    console.error("Execute query error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}

