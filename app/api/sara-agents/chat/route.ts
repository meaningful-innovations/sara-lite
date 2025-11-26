import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { openai } from "@/lib/openai";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequest {
  agentId: string;
  message: string;
  conversationHistory: ChatMessage[];
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body: ChatRequest = await request.json();
    const { agentId, message, conversationHistory = [] } = body;

    if (!agentId || !message?.trim()) {
      return NextResponse.json(
        { error: "Agent ID and message are required" },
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

    // Fetch recent runs for context (fewer runs for follow-up to save tokens)
    const runs = await prisma.saraAgentRun.findMany({
      where: {
        agentId,
        status: "success",
      },
      orderBy: {
        ranAt: "desc",
      },
      take: 5, // Less runs for follow-up questions
    });

    if (runs.length === 0) {
      return NextResponse.json(
        { error: "No data available to discuss" },
        { status: 404 }
      );
    }

    // Prepare data context (more concise for follow-ups)
    const dataContext = prepareContextForChat(agent, runs);

    // Generate response using OpenAI with streaming
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        
        try {
          // Stream the response
          await generateChatResponseStream(
            dataContext,
            message,
            conversationHistory,
            (chunk: string) => {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: chunk })}\n\n`)
              );
            }
          );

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
    console.error("Chat error:", error);
    return NextResponse.json(
      { 
        error: error instanceof Error ? error.message : "Chat failed",
        details: "Unable to process your message"
      },
      { status: 500 }
    );
  }
}

function prepareContextForChat(agent: any, runs: any[]): string {
  let context = `# DATA CONTEXT\n\n`;
  context += `## Agent: ${agent.name}\n`;
  if (agent.description) {
    context += `Description: ${agent.description}\n`;
  }
  context += `Frequency: ${agent.frequency}\n`;
  context += `Analyzing: Last ${runs.length} runs\n\n`;

  context += `## Detailed Report Data\n\n`;
  context += `You have access to the complete data from each run. Use this data to answer specific questions about individual entries, people, transactions, or records.\n\n`;

  // Reverse to show oldest to newest
  const chronologicalRuns = [...runs].reverse();

  chronologicalRuns.forEach((run, index) => {
    const runDate = new Date(run.ranAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    try {
      const data = JSON.parse(run.resultData);
      
      context += `### Run ${index + 1} (${runDate})\n`;
      context += `- Total Rows: ${run.rowCount || data.length}\n`;
      context += `- Display Type: ${run.outputType}\n`;
      if (run.outputType === "BAR_CHART" || run.outputType === "PIE_CHART") {
        context += `- Note: Although displayed as a ${run.outputType.toLowerCase().replace('_', ' ')}, you have access to the complete underlying data with all columns and details.\n`;
      }
      context += `\n`;

      if (data.length > 0) {
        const firstRow = data[0];
        const columns = Object.keys(firstRow);
        
        // Calculate statistics for numeric columns
        const numericColumns = columns.filter((col) => {
          return data.some((row: any) => !isNaN(Number(row[col])) && row[col] !== "" && row[col] !== null);
        });

        if (numericColumns.length > 0) {
          context += `**Summary Statistics:**\n`;
          numericColumns.forEach((col) => {
            const values = data
              .map((row: any) => Number(row[col]))
              .filter((v: number) => !isNaN(v));
            
            if (values.length > 0) {
              const sum = values.reduce((a: number, b: number) => a + b, 0);
              const avg = sum / values.length;
              const max = Math.max(...values);
              const min = Math.min(...values);
              context += `- ${col}: Total=${sum.toFixed(0)}, Avg=${avg.toFixed(2)}, Max=${max}, Min=${min}\n`;
            }
          });
          context += `\n`;
        }

        // Include ALL data rows (or limit to reasonable size)
        const maxRowsToInclude = 100; // Include up to 100 rows per run
        const rowsToShow = data.slice(0, maxRowsToInclude);
        
        context += `**Complete Data (${rowsToShow.length} rows):**\n`;
        context += `\`\`\`json\n`;
        context += JSON.stringify(rowsToShow, null, 2);
        context += `\n\`\`\`\n`;
        
        if (data.length > maxRowsToInclude) {
          context += `\n*Note: Showing first ${maxRowsToInclude} of ${data.length} total rows*\n`;
        }
      }

      context += `\n`;
    } catch (error) {
      context += `- Error reading data\n\n`;
    }
  });

  return context;
}

async function generateChatResponseStream(
  dataContext: string,
  userMessage: string,
  conversationHistory: ChatMessage[],
  onChunk: (chunk: string) => void
): Promise<void> {
  const systemPrompt = `You are SARA (Strategic Analytics & Reporting Assistant), an AI assistant specializing in data analysis and business intelligence.

You have access to complete report data including all individual records, entries, and transactions. You can answer questions about:
- Specific people, donors, customers, or entities in the data
- Individual transactions, donations, or records
- Trends, patterns, and comparisons across the dataset
- Rankings (top/bottom performers, highest/lowest values)
- Detailed breakdowns by any column or attribute
- Statistics and aggregations

Guidelines:
- ALWAYS reference the actual data provided in the context
- When asked about specific individuals or records, look them up in the data
- Provide exact numbers, names, and values from the dataset
- For "who" questions, identify the specific person/entity from the data
- Be concise but thorough
- If data is not available for a question, say so clearly
- Use a friendly, professional tone`;

  // Build messages array
  const messages: any[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: `${dataContext}\n\nYou have access to the data above. Answer questions about it clearly and specifically.` },
  ];

  // Add conversation history
  conversationHistory.forEach((msg) => {
    messages.push({
      role: msg.role,
      content: msg.content,
    });
  });

  // Add current user message
  messages.push({
    role: "user",
    content: userMessage,
  });

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-4-turbo-preview",
      messages,
      temperature: 0.4,
      max_tokens: 1000,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || "";
      if (content) {
        onChunk(content);
      }
    }
  } catch (error) {
    console.error("OpenAI chat error:", error);
    throw new Error("Failed to generate response. Please try again.");
  }
}

