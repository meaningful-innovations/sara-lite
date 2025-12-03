import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  decryptConnectionString,
  parseConnectionString,
  parseSQLServerConnectionString,
} from "@/lib/database-connectors";
import { extractPostgreSQLSchema, extractMySQLSchema, extractSQLServerSchema, vectorizeDataSourceSchema } from "@/lib/schema-vectorizer";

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

    // Handle CSV data sources
    if (dataSource.type === "csv") {
      const config = dataSource.config ? JSON.parse(dataSource.config) : {};
      const headers = config.headers || [];
      const sampleData = config.sampleData || [];
      
      // Infer types from sample data
      const columnTypes: Record<string, string> = {};
      headers.forEach((header: string) => {
        const values = sampleData.slice(0, 10).map((row: any) => row[header]).filter(Boolean);
        if (values.length > 0) {
          if (values.every((v: any) => !isNaN(Number(v)))) {
            columnTypes[header] = values.some((v: any) => String(v).includes('.')) ? 'numeric' : 'integer';
          } else if (values.every((v: any) => !isNaN(Date.parse(v)))) {
            columnTypes[header] = 'date';
          } else {
            columnTypes[header] = 'text';
          }
        } else {
          columnTypes[header] = 'text';
        }
      });

      return NextResponse.json({
        schema: [{
          tableName: dataSource.name,
          columns: headers.map((col: string) => ({
            name: col,
            type: columnTypes[col] || 'text',
            nullable: true,
          })),
        }],
      });
    }

    // For database sources, try to extract schema from connection
    // First, check if we have cached schema in the database
    let schema: Array<{ tableName: string; columns: Array<{ name: string; type: string; nullable: boolean }> }> = [];
    let hasCachedSchema = false;
    
    // Try to use cached schema if available
    if (dataSource.schema) {
      try {
        const schemaConfig = JSON.parse(dataSource.schema);
        
        // Schema is stored as: { tables: string[], columns: { [tableName]: string[] }, ... }
        // We need to reconstruct the full table objects
        if (schemaConfig.tables && Array.isArray(schemaConfig.tables) && schemaConfig.columns) {
          // Reconstruct schema from cached format
          schema = schemaConfig.tables.map((tableName: string) => {
            const columnNames = schemaConfig.columns[tableName] || [];
            // For cached schema, we don't have type/nullable info, so use defaults
            return {
              tableName,
              columns: columnNames.map((colName: string) => ({
                name: colName,
                type: 'text', // Default type since we don't store it in cache
                nullable: true, // Default to nullable
              })),
            };
          });
          hasCachedSchema = schema.length > 0;
        } else if (schemaConfig.tables && Array.isArray(schemaConfig.tables)) {
          // Legacy format: tables array with full objects
          schema = schemaConfig.tables.map((t: any) => ({
            tableName: t.tableName || t.name,
            columns: (t.columns || []).map((c: any) => ({
              name: typeof c === 'string' ? c : (c.name || c),
              type: c.type || 'text',
              nullable: c.nullable !== false,
            })),
          }));
          hasCachedSchema = schema.length > 0;
        }
      } catch (e) {
        console.warn('Failed to parse cached schema:', e);
        // Schema might be in different format, continue to fetch fresh
      }
    }

    // If we have cached schema, return it immediately and fetch fresh in background
    if (hasCachedSchema) {
      // Fetch fresh schema in background (don't await)
      (async () => {
        try {
          const connectionString = decryptConnectionString(dataSource.connectionString!);
          
          const fetchSchemaWithTimeout = async (timeoutMs: number = 5000) => {
            return Promise.race([
              (async () => {
                if (dataSource.type === "postgresql") {
                  const tables = await extractPostgreSQLSchema(connectionString);
                  return tables.map(t => ({
                    tableName: t.tableName,
                    columns: t.columns.map(c => ({
                      name: c.name,
                      type: c.type,
                      nullable: c.nullable,
                    })),
                  }));
                } else if (dataSource.type === "mysql") {
                  const tables = await extractMySQLSchema(connectionString);
                  return tables.map(t => ({
                    tableName: t.tableName,
                    columns: t.columns.map(c => ({
                      name: c.name,
                      type: c.type,
                      nullable: c.nullable,
                    })),
                  }));
                } else if (dataSource.type === "sqlserver" || dataSource.type === "raisers_edge_sql") {
                  const tables = await extractSQLServerSchema(connectionString);
                  return tables.map(t => ({
                    tableName: t.tableName,
                    columns: t.columns.map(c => ({
                      name: c.name,
                      type: c.type,
                      nullable: c.nullable,
                    })),
                  }));
                }
                return [];
              })(),
              new Promise<never>((_, reject) => 
                setTimeout(() => reject(new Error('Connection timeout')), timeoutMs)
              ),
            ]);
          };

          const freshSchema = await fetchSchemaWithTimeout(5000); // 5 second timeout for background fetch
          if (freshSchema && freshSchema.length > 0) {
            // Could update cache here if needed
            console.log(`[Schema] Successfully fetched fresh schema for dataSourceId: ${id}`);
          }
        } catch (error) {
          // Silently fail in background - cached schema is already being used
          console.warn(`[Schema] Background fetch failed for dataSourceId: ${id}:`, error);
        }
      })();
    } else {
      // No cached schema, must fetch fresh (with longer timeout)
      try {
        const connectionString = decryptConnectionString(dataSource.connectionString!);
        
        const fetchSchemaWithTimeout = async (timeoutMs: number = 10000) => {
          return Promise.race([
            (async () => {
              if (dataSource.type === "postgresql") {
                const tables = await extractPostgreSQLSchema(connectionString);
                return tables.map(t => ({
                  tableName: t.tableName,
                  columns: t.columns.map(c => ({
                    name: c.name,
                    type: c.type,
                    nullable: c.nullable,
                  })),
                }));
              } else if (dataSource.type === "mysql") {
                const tables = await extractMySQLSchema(connectionString);
                return tables.map(t => ({
                  tableName: t.tableName,
                  columns: t.columns.map(c => ({
                    name: c.name,
                    type: c.type,
                    nullable: c.nullable,
                  })),
                }));
              } else if (dataSource.type === "sqlserver" || dataSource.type === "raisers_edge_sql") {
                const tables = await extractSQLServerSchema(connectionString);
                return tables.map(t => ({
                  tableName: t.tableName,
                  columns: t.columns.map(c => ({
                    name: c.name,
                    type: c.type,
                    nullable: c.nullable,
                  })),
                }));
              }
              return [];
            })(),
            new Promise<never>((_, reject) => 
              setTimeout(() => reject(new Error('Connection timeout')), timeoutMs)
            ),
          ]);
        };

        const freshSchema = await fetchSchemaWithTimeout(10000); // 10 second timeout
        if (freshSchema && freshSchema.length > 0) {
          schema = freshSchema;
        }
      } catch (error) {
        // No cached schema and fetch failed
        throw new Error(
          error instanceof Error && error.message.includes('timeout')
            ? "Connection timeout: Unable to connect to database. Please check your connection settings or try again later."
            : `Failed to fetch schema: ${error instanceof Error ? error.message : "Unknown error"}`
        );
      }
    }

    // Filter by selected tables if specified
    const schemaConfig = dataSource.schema ? JSON.parse(dataSource.schema) : null;
    if (schemaConfig?.selectedTables && schemaConfig.selectedTables.length > 0) {
      const selectedSet = new Set(schemaConfig.selectedTables);
      schema = schema.filter(table => selectedSet.has(table.tableName));
    }

    return NextResponse.json({ schema });
  } catch (error) {
    console.error("Fetch schema error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch schema" },
      { status: 500 }
    );
  }
}

// POST: Force refresh schema from database and re-vectorize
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
    const dataSource = await prisma.dataSource.findFirst({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    if (!dataSource) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }

    // CSV data sources don't need schema refresh from external source
    if (dataSource.type === "csv") {
      return NextResponse.json({ 
        message: "CSV schema is derived from the uploaded file",
        refreshed: false 
      });
    }

    // Fetch fresh schema from database
    const connectionString = decryptConnectionString(dataSource.connectionString!);
    let freshSchema: Array<{ tableName: string; columns: Array<{ name: string; type: string; nullable: boolean }> }> = [];

    console.log(`[Schema Refresh] Starting refresh for dataSourceId: ${id}, type: ${dataSource.type}`);

    if (dataSource.type === "postgresql") {
      const tables = await extractPostgreSQLSchema(connectionString);
      freshSchema = tables.map(t => ({
        tableName: t.tableName,
        columns: t.columns.map(c => ({
          name: c.name,
          type: c.type,
          nullable: c.nullable,
        })),
      }));
    } else if (dataSource.type === "mysql") {
      const tables = await extractMySQLSchema(connectionString);
      freshSchema = tables.map(t => ({
        tableName: t.tableName,
        columns: t.columns.map(c => ({
          name: c.name,
          type: c.type,
          nullable: c.nullable,
        })),
      }));
    } else if (dataSource.type === "sqlserver" || dataSource.type === "raisers_edge_sql") {
      const tables = await extractSQLServerSchema(connectionString);
      freshSchema = tables.map(t => ({
        tableName: t.tableName,
        columns: t.columns.map(c => ({
          name: c.name,
          type: c.type,
          nullable: c.nullable,
        })),
      }));
    }

    if (freshSchema.length === 0) {
      return NextResponse.json(
        { error: "No tables found in database" },
        { status: 400 }
      );
    }

    console.log(`[Schema Refresh] Found ${freshSchema.length} tables`);

    // Parse existing schema config to preserve selectedTables
    const existingSchemaConfig = dataSource.schema ? JSON.parse(dataSource.schema) : {};
    const selectedTables = existingSchemaConfig.selectedTables || freshSchema.map(t => t.tableName);

    // Build new schema config with fresh column data
    const columns: Record<string, string[]> = {};
    const columnTypes: Record<string, Record<string, string>> = {};
    
    freshSchema.forEach(table => {
      columns[table.tableName] = table.columns.map(c => c.name);
      columnTypes[table.tableName] = {};
      table.columns.forEach(c => {
        columnTypes[table.tableName][c.name] = c.type;
      });
    });

    const newSchemaConfig = {
      tables: freshSchema.map(t => t.tableName),
      columns,
      columnTypes,
      selectedTables,
      lastRefreshed: new Date().toISOString(),
    };

    // Update database with new schema
    await prisma.dataSource.update({
      where: { id },
      data: {
        schema: JSON.stringify(newSchemaConfig),
        lastSyncAt: new Date(),
      },
    });

    console.log(`[Schema Refresh] Updated schema in database for dataSourceId: ${id}`);

    // Re-vectorize schema in background
    vectorizeDataSourceSchema(id, connectionString, dataSource.type, selectedTables)
      .then(() => {
        console.log(`[Schema Refresh] Successfully re-vectorized schema for dataSourceId: ${id}`);
      })
      .catch((error) => {
        console.error(`[Schema Refresh] Failed to re-vectorize schema for dataSourceId: ${id}:`, error);
      });

    return NextResponse.json({
      message: "Schema refreshed successfully",
      refreshed: true,
      tableCount: freshSchema.length,
      tables: freshSchema.map(t => t.tableName),
    });
  } catch (error) {
    console.error("Schema refresh error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to refresh schema" },
      { status: 500 }
    );
  }
}

