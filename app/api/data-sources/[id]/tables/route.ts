import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  decryptConnectionString,
  getPostgreSQLTables,
  getMySQLTables,
  getSQLServerTables,
} from "@/lib/database-connectors";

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
    const dataSource = await prisma.dataSource.findFirst({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    if (!dataSource) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }

    if (dataSource.type === "csv") {
      return NextResponse.json({ tables: [] }); // CSV doesn't have multiple tables
    }

    const connectionString = decryptConnectionString(dataSource.connectionString!);
    let tables: string[] = [];

    if (dataSource.type === "postgresql") {
      tables = await getPostgreSQLTables(connectionString);
    } else if (dataSource.type === "mysql") {
      const config = dataSource.config ? JSON.parse(dataSource.config) : null;
      if (!config) {
        return NextResponse.json(
          { error: "MySQL config not found" },
          { status: 400 }
        );
      }
      tables = await getMySQLTables(config);
    } else if (dataSource.type === "sqlserver") {
      tables = await getSQLServerTables(connectionString);
    }

    return NextResponse.json({ tables });
  } catch (error) {
    console.error("Fetch tables error:", error);
    return NextResponse.json(
      { error: "Failed to fetch tables" },
      { status: 500 }
    );
  }
}

