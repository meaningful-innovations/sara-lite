import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  getPostgreSQLTables,
  getMySQLTables,
  getSQLServerTables,
  decryptConnectionString,
  parseConnectionString,
} from "@/lib/database-connectors";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const fetchTablesSchema = z.object({
  type: z.enum(["postgresql", "mysql", "sqlserver"]),
  connectionString: z.string().optional(),
  config: z.object({
    host: z.string(),
    port: z.number(),
    user: z.string(),
    password: z.string(),
    database: z.string(),
  }).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { type, connectionString, config } = fetchTablesSchema.parse(body);

    let tables: string[] = [];

    if (type === "postgresql") {
      if (!connectionString) {
        return NextResponse.json(
          { error: "Connection string required for PostgreSQL" },
          { status: 400 }
        );
      }
      tables = await getPostgreSQLTables(connectionString);
    } else if (type === "mysql") {
      let mysqlConfig;
      if (connectionString) {
        // Parse connection string
        try {
          mysqlConfig = parseConnectionString(connectionString);
          tables = await getMySQLTables(mysqlConfig);
        } catch (error) {
          return NextResponse.json(
            { error: `Failed to parse MySQL connection string: ${error instanceof Error ? error.message : 'Invalid format'}` },
            { status: 400 }
          );
        }
      } else if (config) {
        tables = await getMySQLTables(config);
      } else {
        return NextResponse.json(
          { error: "Connection string or config required for MySQL" },
          { status: 400 }
        );
      }
    } else if (type === "sqlserver") {
      if (!connectionString) {
        return NextResponse.json(
          { error: "Connection string required for SQL Server" },
          { status: 400 }
        );
      }
      tables = await getSQLServerTables(connectionString);
    }

    return NextResponse.json({ tables }, { status: 200 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Fetch tables error:", error);
    return NextResponse.json(
      { error: "Failed to fetch tables" },
      { status: 500 }
    );
  }
}

