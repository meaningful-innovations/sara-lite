import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import crypto from "crypto";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    // Verify ownership
    const dashboard = await prisma.dashboard.findFirst({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    if (!dashboard) {
      return NextResponse.json(
        { error: "Dashboard not found" },
        { status: 404 }
      );
    }

    // Generate share token if not exists
    let shareToken = dashboard.shareToken;
    if (!shareToken) {
      shareToken = crypto.randomBytes(32).toString("hex");
    }

    // Update dashboard to be public and set share token
    const updatedDashboard = await prisma.dashboard.update({
      where: { id },
      data: {
        isPublic: true,
        shareToken,
      },
    });

    const shareUrl = `${process.env.NEXTAUTH_URL}/shared/${shareToken}`;

    return NextResponse.json({
      shareUrl,
      shareToken,
    });
  } catch (error) {
    console.error("Share dashboard error:", error);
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

    // Unshare dashboard
    await prisma.dashboard.updateMany({
      where: {
        id,
        userId: (session.user as any).id,
      },
      data: {
        isPublic: false,
        shareToken: null,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Unshare dashboard error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

