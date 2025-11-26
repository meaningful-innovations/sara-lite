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

    const dataSources = await prisma.dataSource.findMany({
      where: {
        userId: (session.user as any).id,
      },
      select: {
        id: true,
        name: true,
        type: true,
        status: true,
        schema: true,
        lastSyncAt: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Parse schema for each data source
    const dataSourcesWithSchema = dataSources.map((ds) => {
      let selectedTables: string[] | undefined = undefined;
      let primaryTable: string | null = null;
      if (ds.schema) {
        try {
          const schemaData = JSON.parse(ds.schema);
          // Only set selectedTables if it exists in the schema (preserve undefined if not set)
          if ('selectedTables' in schemaData) {
            selectedTables = schemaData.selectedTables || [];
          }
          primaryTable = schemaData.primaryTable || null;
        } catch (e) {
          // Schema might be in old format
        }
      }

      return {
        id: ds.id,
        name: ds.name,
        type: ds.type,
        status: ds.status,
        selectedTables,
        primaryTable,
        lastSyncAt: ds.lastSyncAt,
        createdAt: ds.createdAt,
        updatedAt: ds.updatedAt,
      };
    });

    return NextResponse.json({ dataSources: dataSourcesWithSchema });
  } catch (error) {
    console.error("List data sources error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

