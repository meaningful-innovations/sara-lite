import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { openai } from "@/lib/openai";

interface AnalyzeRequest {
  agentId: string;
  maxRuns?: number; // Limit number of runs to analyze (default: 10)
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body: AnalyzeRequest = await request.json();
    const { agentId, maxRuns = 10 } = body;

    if (!agentId) {
      return NextResponse.json(
        { error: "Agent ID required" },
        { status: 400 }
      );
    }

    // Verify agent ownership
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

    // Fetch recent runs
    const runs = await prisma.saraAgentRun.findMany({
      where: {
        agentId,
        status: "success",
      },
      orderBy: {
        ranAt: "desc",
      },
      take: maxRuns,
    });

    if (runs.length === 0) {
      return NextResponse.json(
        { error: "No successful runs found to analyze" },
        { status: 404 }
      );
    }

    // Prepare data for analysis
    const analysisData = prepareDataForAnalysis(agent, runs);

    // Generate AI analysis with streaming
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        
        try {
          // Send initial metadata
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "metadata", runsAnalyzed: runs.length, agentName: agent.name })}\n\n`
            )
          );

          // Stream the analysis
          await generateAIAnalysisStream(analysisData, (chunk: string) => {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: chunk })}\n\n`)
            );
          });

          // Send completion
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`)
          );
          controller.close();
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : "Streaming failed";
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "error", error: errorMessage })}\n\n`)
          );
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("Report analysis error:", error);
    return NextResponse.json(
      { 
        error: error instanceof Error ? error.message : "Analysis failed",
        details: "Unable to generate report analysis"
      },
      { status: 500 }
    );
  }
}

function prepareDataForAnalysis(agent: any, runs: any[]): string {
  let context = `# REPORT ANALYSIS REQUEST\n\n`;
  context += `## Agent Information\n`;
  context += `- Name: ${agent.name}\n`;
  context += `- Description: ${agent.description || "N/A"}\n`;
  context += `- Frequency: ${agent.frequency}\n`;
  context += `- Total Runs Analyzed: ${runs.length}\n\n`;

  context += `## Historical Data\n\n`;

  // Reverse to show oldest to newest
  const chronologicalRuns = [...runs].reverse();

  chronologicalRuns.forEach((run, index) => {
    const runDate = new Date(run.ranAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    try {
      const data = JSON.parse(run.resultData);
      const meta = run.resultMeta ? JSON.parse(run.resultMeta) : {};

      context += `### Run ${index + 1} - ${runDate}\n`;
      context += `- Row Count: ${run.rowCount || data.length}\n`;
      context += `- Display Type: ${run.outputType}\n`;
      if (run.outputType === "BAR_CHART" || run.outputType === "PIE_CHART") {
        context += `- Note: Displayed as ${run.outputType.toLowerCase().replace('_', ' ')}, but complete data available below\n`;
      }
      
      if (meta.sql) {
        context += `- Query: ${meta.sql.substring(0, 150)}${meta.sql.length > 150 ? "..." : ""}\n`;
      }

        // Add summary statistics for numeric columns
        if (data.length > 0) {
          const firstRow = data[0];
          const columns = Object.keys(firstRow);
          
          // Calculate statistics for numeric columns
          const numericColumns = columns.filter((col) => {
            return data.some((row: any) => !isNaN(Number(row[col])) && row[col] !== "" && row[col] !== null);
          });

          if (numericColumns.length > 0) {
            context += `- Numeric Summaries:\n`;
            numericColumns.forEach((col) => {
              const values = data
                .map((row: any) => Number(row[col]))
                .filter((v: number) => !isNaN(v));
              
              if (values.length > 0) {
                const sum = values.reduce((a: number, b: number) => a + b, 0);
                const avg = sum / values.length;
                const min = Math.min(...values);
                const max = Math.max(...values);
                
                context += `  - ${col}: Sum=${sum.toFixed(2)}, Avg=${avg.toFixed(2)}, Min=${min}, Max=${max}\n`;
              }
            });
          }

          // Show ALL data (or reasonable subset)
          const maxRowsToInclude = 50; // Include up to 50 rows per run for initial analysis
          const rowsToShow = data.slice(0, maxRowsToInclude);
          
          context += `- Complete Data (${rowsToShow.length} rows):\n`;
          context += `\`\`\`json\n`;
          context += JSON.stringify(rowsToShow, null, 2);
          context += `\n\`\`\`\n`;
          
          if (data.length > maxRowsToInclude) {
            context += `\n*Showing first ${maxRowsToInclude} of ${data.length} total rows*\n`;
          }
        }

      context += `\n`;
    } catch (error) {
      console.error(`Error parsing run ${index + 1}:`, error);
      context += `- Error parsing data for this run\n\n`;
    }
  });

  return context;
}

async function generateAIAnalysisStream(
  dataContext: string,
  onChunk: (chunk: string) => void
): Promise<void> {
  const systemPrompt = `You are SARA (Strategic Analytics & Reporting Assistant), an expert data analyst specializing in trend analysis, pattern recognition, and business intelligence.

You have access to complete historical report data including all individual records, transactions, and entries. Your role is to analyze this data and provide actionable insights.

Focus on:
1. **Trend Analysis**: Identify upward/downward trends over time
2. **Pattern Recognition**: Spot recurring patterns, seasonality, anomalies
3. **Comparative Analysis**: Compare runs to identify changes
4. **Key Metrics**: Highlight important numbers and their significance
5. **Top Performers**: Identify highest/lowest values and who/what they represent
6. **Actionable Insights**: Provide concrete recommendations based on data
7. **Data Quality**: Note any data quality issues or inconsistencies

Guidelines:
- Reference actual data including specific names, values, and records
- Be specific with numbers and percentages
- Highlight significant changes (e.g., "increased by 25%")
- When relevant, mention top performers or notable individual entries
- Use clear, professional language
- Structure your analysis in sections
- Focus on what matters most to business decisions
- If data is limited, acknowledge it but still provide useful insights`;

  const userPrompt = `${dataContext}

Please analyze this historical report data and provide a comprehensive analysis covering:

1. **Executive Summary**: 2-3 sentence overview of key findings
2. **Trend Analysis**: What patterns do you see over time?
3. **Key Metrics**: Highlight the most important numbers
4. **Changes & Anomalies**: Any significant changes or unusual patterns?
5. **Insights & Recommendations**: What actions should be taken based on this data?

Format your response in clear sections with markdown formatting.`;

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-4-turbo-preview",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.3, // Lower temperature for more consistent, factual analysis
      max_tokens: 2000,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || "";
      if (content) {
        onChunk(content);
      }
    }
  } catch (error) {
    console.error("OpenAI analysis error:", error);
    throw new Error("Failed to generate AI analysis. Please try again.");
  }
}

