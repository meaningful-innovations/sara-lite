import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = searchParams.get("query");

    if (!query) {
      return NextResponse.json(
        { error: "Query parameter required" },
        { status: 400 }
      );
    }

    // Find a message with this query text
    const message = await prisma.message.findFirst({
      where: {
        query: query,
        role: "user",
        conversation: {
          userId: (session.user as any).id,
        },
      },
      include: {
        conversation: {
          include: {
            dataSource: {
              select: {
                id: true,
                name: true,
                type: true,
              },
            },
            messages: {
              orderBy: { createdAt: "asc" },
            },
          },
        },
      },
      orderBy: {
        createdAt: "desc", // Get the most recent conversation with this query
      },
    });

    if (!message || !message.conversation) {
      return NextResponse.json({ conversation: null });
    }

    return NextResponse.json({ conversation: message.conversation });
  } catch (error) {
    console.error("Find conversation by query error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}






