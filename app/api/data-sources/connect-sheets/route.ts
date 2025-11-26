import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { vectorizeCSVSchema } from "@/lib/schema-vectorizer";
import { z } from "zod";

const sheetsSchema = z.object({
  name: z.string().min(1),
  spreadsheetId: z.string().min(1),
  sheetName: z.string().optional(),
  range: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { name, spreadsheetId, sheetName, range } = sheetsSchema.parse(body);

    // In a full implementation, we would:
    // 1. Use Google Sheets API with user's OAuth token
    // 2. Fetch sheet data
    // 3. Extract headers and sample rows
    // 4. Vectorize the schema

    // For now, we'll create a placeholder that users can manually configure
    const config = {
      spreadsheetId,
      sheetName: sheetName || "Sheet1",
      range: range || "A1:Z1000",
    };

    const dataSource = await prisma.dataSource.create({
      data: {
        userId: (session.user as any).id,
        name,
        type: "google_sheets",
        status: "connected",
        config: JSON.stringify(config),
        schema: JSON.stringify({ note: "Google Sheets integration requires manual setup" }),
      },
    });

    return NextResponse.json({
      dataSource: {
        id: dataSource.id,
        name: dataSource.name,
        type: dataSource.type,
        status: dataSource.status,
        createdAt: dataSource.createdAt,
      },
      message: "Google Sheets connection created. Full integration requires OAuth setup.",
    }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Connect Google Sheets error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

