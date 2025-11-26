import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  testPostgreSQLConnection,
  testMySQLConnection,
  testSQLServerConnection,
  encryptConnectionString,
  parseConnectionString,
} from "@/lib/database-connectors";
import { vectorizeDataSourceSchema } from "@/lib/schema-vectorizer";
import { z } from "zod";

const connectSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["postgresql", "mysql", "sqlserver", "raisers_edge_sql"]),
  connectionString: z.string().optional(),
  config: z.object({
    host: z.string(),
    port: z.number(),
    user: z.string(),
    password: z.string(),
    database: z.string(),
  }).optional(),
  selectedTables: z.array(z.string()).optional(), // Array of table names to include
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { name, type, connectionString, config, selectedTables } = connectSchema.parse(body);

    // Test connection
    let isConnected = false;
    let finalConnectionString = "";

    if (type === "postgresql") {
      if (!connectionString) {
        return NextResponse.json(
          { error: "Connection string required for PostgreSQL" },
          { status: 400 }
        );
      }
      isConnected = await testPostgreSQLConnection(connectionString);
      finalConnectionString = connectionString;
    } else if (type === "mysql") {
      let mysqlConfig;
      if (connectionString) {
        // Parse connection string
        try {
          mysqlConfig = parseConnectionString(connectionString);
          isConnected = await testMySQLConnection(mysqlConfig);
          finalConnectionString = connectionString;
        } catch (error) {
          return NextResponse.json(
            { error: `Failed to parse MySQL connection string: ${error instanceof Error ? error.message : 'Invalid format'}` },
            { status: 400 }
          );
        }
      } else if (config) {
        mysqlConfig = config;
        isConnected = await testMySQLConnection(config);
        finalConnectionString = `mysql://${config.user}:${encodeURIComponent(config.password)}@${config.host}:${config.port}/${config.database}`;
      } else {
        return NextResponse.json(
          { error: "Connection string or config required for MySQL" },
          { status: 400 }
        );
      }
    } else if (type === "sqlserver" || type === "raisers_edge_sql") {
      if (!connectionString) {
        return NextResponse.json(
          { error: "Connection string required for SQL Server" },
          { status: 400 }
        );
      }
      isConnected = await testSQLServerConnection(connectionString);
      finalConnectionString = connectionString;
    }

    if (!isConnected) {
      return NextResponse.json(
        { error: "Failed to connect to database" },
        { status: 400 }
      );
    }

    // Encrypt connection string
    const encryptedConnectionString = encryptConnectionString(finalConnectionString);

    // Save to database with selected tables in config
    // For MySQL, store the parsed config if we parsed from connection string
    let dataSourceConfig = config ? JSON.stringify(config) : null;
    if (type === "mysql" && connectionString && !config) {
      // Store the parsed config for MySQL connection strings
      const parsedConfig = parseConnectionString(connectionString);
      dataSourceConfig = JSON.stringify(parsedConfig);
    }
    const schemaConfig = selectedTables && selectedTables.length > 0 
      ? JSON.stringify({ selectedTables }) 
      : null;

    const dataSource = await prisma.dataSource.create({
      data: {
        userId: (session.user as any).id,
        name,
        type,
        status: "connected",
        connectionString: encryptedConnectionString,
        config: dataSourceConfig,
        schema: schemaConfig, // Store selected tables in schema field
      },
    });

    // Vectorize schema in background (don't await to avoid timeout)
    // Only vectorize selected tables if provided
    vectorizeDataSourceSchema(
      dataSource.id, 
      finalConnectionString, 
      type,
      selectedTables && selectedTables.length > 0 ? selectedTables : undefined
    )
      .then(() => {
        console.log(`[Data Source] Successfully vectorized schema for dataSourceId: ${dataSource.id}`);
        // Optionally update status or lastSyncAt here
      })
      .catch((error) => {
        console.error(`[Data Source] Failed to vectorize schema for dataSourceId: ${dataSource.id}:`, error);
        // Log error but don't fail the connection - fallback mechanism will handle it
        // In production, you might want to:
        // 1. Store error in database
        // 2. Set up retry mechanism
        // 3. Notify user that schema indexing is in progress
      });

    return NextResponse.json({
      dataSource: {
        id: dataSource.id,
        name: dataSource.name,
        type: dataSource.type,
        status: dataSource.status,
        createdAt: dataSource.createdAt,
      },
    }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Connect data source error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

