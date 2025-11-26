import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { executeQuery } from "@/lib/query-engine";
import { sendEmail, generateAgentNotificationEmail } from "@/lib/email";

/**
 * Cron endpoint for running due SARA Agents
 * 
 * This endpoint should be called by:
 * - Vercel Cron Jobs (configured in vercel.json)
 * - External cron services (cron-job.org, EasyCron, etc.)
 * - System crontab
 * 
 * For security, verify the request is from a trusted source
 */
export async function GET(request: NextRequest) {
  try {
    // Verify cron secret if configured (recommended for security)
    const authHeader = request.headers.get('authorization');
    if (process.env.CRON_SECRET) {
      if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        console.error('[Cron] Unauthorized request');
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    console.log('[Cron] Starting scheduled agent runs...');

    // Get all enabled agents
    const agents = await prisma.saraAgent.findMany({
      where: {
        enabled: true,
      },
    });

    console.log(`[Cron] Found ${agents.length} enabled agents`);

    const results = [];
    let successCount = 0;
    let failCount = 0;

    for (const agent of agents) {
      try {
        // Check if agent should run based on frequency and last run
        if (!shouldRunAgent(agent)) {
          console.log(`[Cron] Skipping agent "${agent.name}" - not due yet`);
          continue;
        }

        console.log(`[Cron] Running agent "${agent.name}" (${agent.id})`);

        // Determine the query to execute
        let queryText = agent.queryText;
        if (agent.savedQueryId && !queryText) {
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

        successCount++;
        results.push({
          agentId: agent.id,
          agentName: agent.name,
          status: "success",
          rowCount,
        });

        console.log(`[Cron] ✅ Agent "${agent.name}" completed: ${rowCount} rows`);
      } catch (error) {
        console.error(`[Cron] ❌ Error running agent ${agent.name}:`, error);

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

        failCount++;
        results.push({
          agentId: agent.id,
          agentName: agent.name,
          status: "error",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    console.log(`[Cron] Completed: ${successCount} successful, ${failCount} failed`);

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      totalAgents: agents.length,
      executed: results.length,
      successful: successCount,
      failed: failCount,
      results,
    });
  } catch (error) {
    console.error("[Cron] Fatal error:", error);
    return NextResponse.json(
      { 
        error: "Cron job failed",
        details: error instanceof Error ? error.message : String(error)
      },
      { status: 500 }
    );
  }
}

/**
 * Determine if an agent should run based on its frequency and last run time
 */
function shouldRunAgent(agent: any): boolean {
  if (!agent.lastRunAt) {
    return true; // Never run before, should run now
  }

  const now = new Date();
  const lastRun = new Date(agent.lastRunAt);
  const hoursSinceLastRun = (now.getTime() - lastRun.getTime()) / (1000 * 60 * 60);

  switch (agent.frequency.toLowerCase()) {
    case 'daily':
      return hoursSinceLastRun >= 23; // Run if it's been ~24 hours
    case 'weekly':
      return hoursSinceLastRun >= 167; // Run if it's been ~7 days
    case 'monthly':
      return hoursSinceLastRun >= 719; // Run if it's been ~30 days
    default:
      // For custom frequencies, run daily as default
      return hoursSinceLastRun >= 23;
  }
}

// Also support POST for testing
export async function POST(request: NextRequest) {
  return GET(request);
}

