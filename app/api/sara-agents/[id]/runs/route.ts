import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
    const agentId = id;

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

    // Fetch runs for this agent
    const runs = await prisma.saraAgentRun.findMany({
      where: {
        agentId,
      },
      orderBy: {
        ranAt: "desc",
      },
    });

    return NextResponse.json({ runs });
  } catch (error) {
    console.error("Fetch agent runs error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

