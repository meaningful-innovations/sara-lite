import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { executeQuery } from "@/lib/query-engine";
import { sendEmail, generateAgentNotificationEmail } from "@/lib/email";
import { z } from "zod";

const runAgentSchema = z.object({
  agentId: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { agentId } = runAgentSchema.parse(body);

    let agentsToRun;
    if (agentId) {
      // Run specific agent
      const agent = await prisma.saraAgent.findFirst({
        where: {
          id: agentId,
          userId: (session.user as any).id,
        },
      });

      if (!agent) {
        return NextResponse.json(
          { error: "Agent not found or access denied" },
          { status: 404 }
        );
      }

      agentsToRun = [agent];
    } else {
      // Run all enabled agents for this user
      agentsToRun = await prisma.saraAgent.findMany({
        where: {
          userId: (session.user as any).id,
          enabled: true,
        },
      });
    }

    const results = [];

    for (const agent of agentsToRun) {
      try {
        console.log(`[SARA Agent] Running agent: ${agent.name} (${agent.id})`);

        // Determine the query to execute
        let queryText = agent.queryText;
        if (agent.savedQueryId && !queryText) {
          // Load query from saved query
          const savedQuery = await prisma.starredQuery.findUnique({
            where: { id: agent.savedQueryId },
          });
          if (savedQuery) {
            queryText = savedQuery.query;
          }
        }

        if (!queryText) {
          throw new Error("No query text found for agent");
        }

        // Execute the query
        const outputTypeMap: Record<string, "table" | "bar_chart" | "pie_chart"> = {
          TABLE: "table",
          BAR_CHART: "bar_chart",
          PIE_CHART: "pie_chart",
        };
        const outputType = outputTypeMap[agent.outputType] || "table";

        const result = await executeQuery({
          dataSourceId: agent.dataSourceId,
          query: queryText,
          outputType,
        });

        if (!result.success) {
          throw new Error(result.error || "Query execution failed");
        }

        const resultData = result.data || [];
        const rowCount = resultData.length;

        // Store the run result
        const run = await prisma.saraAgentRun.create({
          data: {
            agentId: agent.id,
            ranAt: new Date(),
            rowCount,
            outputType: agent.outputType,
            resultData: JSON.stringify(resultData),
            resultMeta: JSON.stringify({
              sql: result.sql,
              summary: result.summary,
              columns: resultData.length > 0 ? Object.keys(resultData[0]) : [],
            }),
            status: "success",
          },
        });

        // Update agent's lastRunAt
        await prisma.saraAgent.update({
          where: { id: agent.id },
          data: { lastRunAt: new Date() },
        });

        // Send notification if enabled
        if (agent.notifyOnRun && agent.notifyEmail) {
          const emailOptions = generateAgentNotificationEmail(
            agent.name,
            rowCount,
            new Date(),
            agent.id
          );
          emailOptions.to = agent.notifyEmail;
          await sendEmail(emailOptions);
        }

        results.push({
          agentId: agent.id,
          agentName: agent.name,
          runId: run.id,
          status: "success",
          rowCount,
        });

        console.log(`[SARA Agent] Successfully ran agent: ${agent.name}, rows: ${rowCount}`);
      } catch (error) {
        console.error(`[SARA Agent] Error running agent ${agent.name}:`, error);

        // Store error run
        await prisma.saraAgentRun.create({
          data: {
            agentId: agent.id,
            ranAt: new Date(),
            rowCount: 0,
            outputType: agent.outputType,
            resultData: "[]",
            resultMeta: "{}",
            status: "error",
            errorMessage: error instanceof Error ? error.message : String(error),
          },
        });

        results.push({
          agentId: agent.id,
          agentName: agent.name,
          status: "error",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return NextResponse.json({
      success: true,
      results,
      totalRun: results.length,
      successful: results.filter((r) => r.status === "success").length,
      failed: results.filter((r) => r.status === "error").length,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Run agents error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

