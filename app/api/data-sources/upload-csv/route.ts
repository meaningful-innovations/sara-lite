import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Papa from "papaparse";
import { vectorizeCSVSchema } from "@/lib/schema-vectorizer";

// Configure route to accept larger file uploads
export const runtime = 'nodejs';
export const maxDuration = 30; // 30 seconds for file processing

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;
    const name = formData.get("name") as string;

    if (!file || !name) {
      return NextResponse.json(
        { error: "File and name are required" },
        { status: 400 }
      );
    }

    // Read file content
    const fileContent = await file.text();

    // Parse CSV
    const parseResult = Papa.parse(fileContent, {
      header: true,
      skipEmptyLines: true,
    });

    if (parseResult.errors.length > 0) {
      return NextResponse.json(
        { error: "Failed to parse CSV", details: parseResult.errors },
        { status: 400 }
      );
    }

    const data = parseResult.data as any[];
    const headers = parseResult.meta.fields || [];

    if (data.length === 0) {
      return NextResponse.json(
        { error: "CSV file is empty" },
        { status: 400 }
      );
    }

    // Store CSV data (in production, you might want to store in S3 or similar)
    const csvData = {
      headers,
      rowCount: data.length,
      sampleData: data.slice(0, 100), // Store first 100 rows as sample
    };

    // Create data source
    const dataSource = await prisma.dataSource.create({
      data: {
        userId: (session.user as any).id,
        name,
        type: "csv",
        status: "connected",
        config: JSON.stringify(csvData),
        schema: JSON.stringify({ headers, rowCount: data.length }),
      },
    });

    // Vectorize CSV schema
    await vectorizeCSVSchema(
      dataSource.id,
      name,
      headers,
      data.slice(0, 10)
    );

    return NextResponse.json({
      dataSource: {
        id: dataSource.id,
        name: dataSource.name,
        type: dataSource.type,
        status: dataSource.status,
        rowCount: data.length,
        columns: headers,
        createdAt: dataSource.createdAt,
      },
    }, { status: 201 });
  } catch (error) {
    console.error("Upload CSV error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

