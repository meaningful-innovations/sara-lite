import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { executeQuery, formatForVisualization } from "@/lib/query-engine";
import { generateNaturalLanguageSummaryStream } from "@/lib/openai";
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
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = await request.json();
    const { dataSourceId, query, conversationId, outputType } = executeQuerySchema.parse(body);

    // Verify data source ownership
    const dataSource = await prisma.dataSource.findFirst({
      where: {
        id: dataSourceId,
        userId: (session.user as any).id,
      },
    });

    if (!dataSource) {
      return new Response(JSON.stringify({ error: "Data source not found or access denied" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Execute query (this still needs to complete first)
    const result = await executeQuery({
      dataSourceId,
      query,
      conversationId: conversationId || undefined,
      outputType,
    });

    if (!result.success) {
      return new Response(JSON.stringify({ error: result.error }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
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

    // Create a readable stream for the summary
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        
        try {
          // Send initial data (non-streaming parts)
          const initialData = {
            type: "initial",
            conversationId: savedConversationId,
            query,
            sql: result.sql,
            data: result.data,
            visualizationData,
            outputType,
          };
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(initialData)}\n\n`));

          // Only generate summary for natural_language output type
          let fullSummary = "";
          if (outputType === "natural_language") {
            // Stream the summary
            for await (const chunk of generateNaturalLanguageSummaryStream(
              query,
              result.sql || "",
              result.data || []
            )) {
              fullSummary += chunk;
              const chunkData = {
                type: "chunk",
                content: chunk,
              };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunkData)}\n\n`));
            }

            // Send completion with full summary
            const completionData = {
              type: "complete",
              summary: fullSummary,
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(completionData)}\n\n`));
          } else {
            // For table, bar_chart, pie_chart - send completion without summary
            const completionData = {
              type: "complete",
              summary: "",
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(completionData)}\n\n`));
          }

          // Save assistant message
          await prisma.message.create({
            data: {
              conversationId: savedConversationId,
              role: "assistant",
              content: fullSummary || "", // Empty for non-natural_language types
              sql: result.sql,
              result: JSON.stringify(result.data),
              outputType,
            },
          });

          controller.close();
        } catch (error) {
          const errorData = {
            type: "error",
            error: error instanceof Error ? error.message : "Streaming failed",
          };
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(errorData)}\n\n`));
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return new Response(JSON.stringify({ error: "Invalid input format" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    console.error("Execute query stream error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

