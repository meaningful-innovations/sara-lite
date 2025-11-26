import { upsertSchemaEmbedding, SchemaMetadata } from "./pinecone";
import { Pool } from "pg";
import sql from "mssql";
import mysql from "mysql2/promise";
import { parseSQLServerConnectionString, parseConnectionString } from "./database-connectors";
import { fetchBlackbaudResources, getBlackbaudAccessToken, BlackbaudAPIResource } from "./blackbaud-connector";

export interface TableSchema {
  tableName: string;
  columns: {
    name: string;
    type: string;
    nullable: boolean;
  }[];
}

export async function extractPostgreSQLSchema(connectionString: string): Promise<TableSchema[]> {
  const pool = new Pool({ connectionString });

  try {
    // Get all tables
    const tablesResult = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
    `);

    const tables: TableSchema[] = [];

    for (const row of tablesResult.rows) {
      const tableName = row.table_name;

      // Get columns for this table
      const columnsResult = await pool.query(`
        SELECT column_name, data_type, is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = $1
        ORDER BY ordinal_position
      `, [tableName]);

      tables.push({
        tableName,
        columns: columnsResult.rows.map((col) => ({
          name: col.column_name,
          type: col.data_type,
          nullable: col.is_nullable === 'YES',
        })),
      });
    }

    return tables;
  } finally {
    await pool.end();
  }
}

export async function extractMySQLSchema(connectionString: string): Promise<TableSchema[]> {
  const config = parseConnectionString(connectionString);
  const connection = await mysql.createConnection(config);

  try {
    // Get all tables
    const [tablesResult] = await connection.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = ?
      AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `, [config.database]);

    const tables: TableSchema[] = [];

    for (const row of tablesResult as any[]) {
      const tableName = row.TABLE_NAME || row.table_name;

      // Get columns for this table
      const [columnsResult] = await connection.query(`
        SELECT column_name, data_type, is_nullable
        FROM information_schema.columns
        WHERE table_schema = ?
        AND table_name = ?
        ORDER BY ordinal_position
      `, [config.database, tableName]);

      tables.push({
        tableName,
        columns: (columnsResult as any[]).map((col) => ({
          name: col.COLUMN_NAME || col.column_name,
          type: col.DATA_TYPE || col.data_type,
          nullable: (col.IS_NULLABLE || col.is_nullable) === 'YES',
        })),
      });
    }

    return tables;
  } finally {
    await connection.end();
  }
}

export async function extractSQLServerSchema(connectionString: string): Promise<TableSchema[]> {
  const config = parseSQLServerConnectionString(connectionString);
  const pool = await sql.connect(config);

  try {
    // Get all tables
    const tablesResult = await pool.request().query(`
      SELECT TABLE_NAME
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_TYPE = 'BASE TABLE'
    `);

    const tables: TableSchema[] = [];

    for (const row of tablesResult.recordset) {
      const tableName = row.TABLE_NAME;

      // Get columns for this table
      const escapedTableName = tableName.replace(/'/g, "''");
      const columnsResult = await pool.request().query(`
        SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = '${escapedTableName}'
        ORDER BY ORDINAL_POSITION
      `);

      tables.push({
        tableName,
        columns: columnsResult.recordset.map((col: any) => ({
          name: col.COLUMN_NAME,
          type: col.DATA_TYPE,
          nullable: col.IS_NULLABLE === 'YES',
        })),
      });
    }

    return tables;
  } finally {
    await pool.close();
  }
}

export async function getSampleData(
  connectionString: string,
  tableName: string,
  columns: string[],
  limit: number = 5
): Promise<Record<string, string[]>> {
  const pool = new Pool({ connectionString });

  try {
    const columnsList = columns.map(c => `"${c}"`).join(", ");
    const result = await pool.query(
      `SELECT ${columnsList} FROM "${tableName}" LIMIT ${limit}`
    );

    const samples: Record<string, string[]> = {};
    columns.forEach((col) => {
      samples[col] = result.rows
        .map((row) => String(row[col]))
        .filter((val) => val && val !== "null");
    });

    return samples;
  } catch (error) {
    console.error(`Error getting sample data for ${tableName}:`, error);
    return {};
  } finally {
    await pool.end();
  }
}

export async function getMySQLSampleData(
  connectionString: string,
  tableName: string,
  columns: string[],
  limit: number = 5
): Promise<Record<string, string[]>> {
  const config = parseConnectionString(connectionString);
  const connection = await mysql.createConnection(config);

  try {
    const columnsList = columns.map(c => `\`${c}\``).join(", ");
    const [rows] = await connection.query(
      `SELECT ${columnsList} FROM \`${tableName}\` LIMIT ?`,
      [limit]
    );

    const samples: Record<string, string[]> = {};
    columns.forEach((col) => {
      samples[col] = (rows as any[])
        .map((row) => String(row[col] || ""))
        .filter((val) => val && val !== "null" && val !== "");
    });

    return samples;
  } catch (error) {
    console.error(`Error getting MySQL sample data for ${tableName}:`, error);
    return {};
  } finally {
    await connection.end();
  }
}

export async function getSQLServerSampleData(
  connectionString: string,
  tableName: string,
  columns: string[],
  limit: number = 5
): Promise<Record<string, string[]>> {
  const config = parseSQLServerConnectionString(connectionString);
  const pool = await sql.connect(config);

  try {
    const columnsList = columns.map(c => `[${c}]`).join(", ");
    const result = await pool.request().query(
      `SELECT TOP ${limit} ${columnsList} FROM [${tableName}]`
    );

    const samples: Record<string, string[]> = {};
    columns.forEach((col) => {
      samples[col] = result.recordset
        .map((row: any) => String(row[col] || ""))
        .filter((val) => val && val !== "null" && val !== "");
    });

    return samples;
  } catch (error) {
    console.error(`Error getting sample data for ${tableName}:`, error);
    return {};
  } finally {
    await pool.close();
  }
}

export async function vectorizeDataSourceSchema(
  dataSourceId: string,
  connectionString: string,
  sourceType: string = "postgresql",
  selectedTables?: string[] // Optional array of table names to include
): Promise<void> {
  try {
    // Extract schema based on source type
    let tables: TableSchema[];
    if (sourceType === "postgresql") {
      tables = await extractPostgreSQLSchema(connectionString);
    } else if (sourceType === "mysql") {
      tables = await extractMySQLSchema(connectionString);
    } else if (sourceType === "sqlserver") {
      tables = await extractSQLServerSchema(connectionString);
    } else {
      throw new Error(`Source type ${sourceType} not yet supported for schema extraction`);
    }

    if (tables.length === 0) {
      console.warn(`[Schema Vectorizer] No tables found for dataSourceId: ${dataSourceId}`);
      return;
    }

    // Filter tables if selectedTables is provided
    if (selectedTables && selectedTables.length > 0) {
      const selectedSet = new Set(selectedTables);
      tables = tables.filter((table) => selectedSet.has(table.tableName));
    }

    console.log(`[Schema Vectorizer] Vectorizing ${tables.length} table(s) for dataSourceId: ${dataSourceId}`);

    // Vectorize each table
    let successCount = 0;
    let errorCount = 0;
    
    for (const table of tables) {
      try {
        const columns = table.columns.map((c) => c.name);
        const columnTypes: Record<string, string> = {};
        table.columns.forEach((c) => {
          columnTypes[c.name] = c.type;
        });

        // Get sample data
        let sampleValues: Record<string, string[]> = {};
        try {
          if (sourceType === "sqlserver") {
            sampleValues = await getSQLServerSampleData(connectionString, table.tableName, columns);
          } else if (sourceType === "mysql") {
            sampleValues = await getMySQLSampleData(connectionString, table.tableName, columns);
          } else {
            sampleValues = await getSampleData(connectionString, table.tableName, columns);
          }
        } catch (sampleError) {
          console.warn(`[Schema Vectorizer] Failed to get sample data for table ${table.tableName}, continuing without samples:`, sampleError);
          // Continue without sample data
        }

        // Create metadata
        const metadata: SchemaMetadata = {
          dataSourceId,
          tableName: table.tableName,
          columns,
          columnTypes,
          sampleValues,
        };

        // Upsert to Pinecone
        const id = `${dataSourceId}_${table.tableName}`;
        await upsertSchemaEmbedding(id, metadata);
        successCount++;
        console.log(`[Schema Vectorizer] Successfully vectorized table: ${table.tableName}`);
      } catch (tableError) {
        errorCount++;
        console.error(`[Schema Vectorizer] Failed to vectorize table ${table.tableName}:`, tableError);
        // Continue with next table instead of failing completely
      }
    }

    console.log(`[Schema Vectorizer] Completed vectorization for dataSourceId: ${dataSourceId}. Success: ${successCount}, Errors: ${errorCount}`);
    
    if (errorCount > 0 && successCount === 0) {
      throw new Error(`Failed to vectorize any tables. ${errorCount} error(s) occurred.`);
    }
    
    // Store schema hash for change detection
    try {
      const { hashSchema } = await import("./schema-sync");
      const tableNames = tables.map(t => t.tableName);
      const columns: Record<string, string[]> = {};
      tables.forEach(table => {
        columns[table.tableName] = table.columns.map(c => c.name);
      });
      const schemaHash = hashSchema(tableNames, columns);
      
      // Update data source with schema hash, but preserve selectedTables and primaryTable
      const { prisma } = await import("./prisma");
      const existingDataSource = await prisma.dataSource.findUnique({
        where: { id: dataSourceId },
        select: { schema: true },
      });
      
      const existingSchema = existingDataSource?.schema ? JSON.parse(existingDataSource.schema) : {};
      const updatedSchema: any = {
        tables: tableNames,
        columns,
        hash: schemaHash,
        lastSyncAt: new Date().toISOString(),
      };
      
      // Preserve selectedTables if it exists
      if ('selectedTables' in existingSchema) {
        updatedSchema.selectedTables = existingSchema.selectedTables;
        console.log('[Schema Vectorizer] Preserving selectedTables:', existingSchema.selectedTables);
      }
      
      // Preserve primaryTable if it exists
      if ('primaryTable' in existingSchema) {
        updatedSchema.primaryTable = existingSchema.primaryTable;
        console.log('[Schema Vectorizer] Preserving primaryTable:', existingSchema.primaryTable);
      }
      
      await prisma.dataSource.update({
        where: { id: dataSourceId },
        data: {
          schema: JSON.stringify(updatedSchema),
          lastSyncAt: new Date(),
        },
      });
    } catch (hashError) {
      console.warn(`[Schema Vectorizer] Failed to store schema hash:`, hashError);
      // Don't fail vectorization if hash storage fails
    }
  } catch (error) {
    console.error(`[Schema Vectorizer] Fatal error vectorizing schema for dataSourceId: ${dataSourceId}:`, error);
    throw error; // Re-throw to be caught by caller
  }
}

export async function vectorizeCSVSchema(
  dataSourceId: string,
  tableName: string,
  headers: string[],
  sampleRows: any[]
): Promise<void> {
  // Infer types from sample data
  const columnTypes: Record<string, string> = {};
  const sampleValues: Record<string, string[]> = {};

  headers.forEach((header) => {
    const values = sampleRows.map((row) => row[header]).filter(Boolean);
    sampleValues[header] = values.slice(0, 5).map(String);

    // Simple type inference
    if (values.every((v) => !isNaN(Number(v)))) {
      columnTypes[header] = values.some((v) => String(v).includes('.')) ? 'numeric' : 'integer';
    } else if (values.every((v) => !isNaN(Date.parse(v)))) {
      columnTypes[header] = 'date';
    } else {
      columnTypes[header] = 'text';
    }
  });

  const metadata: SchemaMetadata = {
    dataSourceId,
    tableName,
    columns: headers,
    columnTypes,
    sampleValues,
  };

  const id = `${dataSourceId}_${tableName}`;
  await upsertSchemaEmbedding(id, metadata);
}

/**
 * Vectorize Blackbaud SKY API schema (endpoints and fields)
 */
export async function vectorizeBlackbaudSchema(
  dataSourceId: string
): Promise<void> {
  try {
    // Get access token
    const accessToken = await getBlackbaudAccessToken(dataSourceId);
    
    // Fetch available resources/endpoints
    const resources = await fetchBlackbaudResources(accessToken);
    
    if (resources.length === 0) {
      console.warn(`[Schema Vectorizer] No resources found for Blackbaud dataSourceId: ${dataSourceId}`);
      return;
    }

    console.log(`[Schema Vectorizer] Vectorizing ${resources.length} resource(s) for Blackbaud dataSourceId: ${dataSourceId}`);

    // Vectorize each resource/endpoint
    let successCount = 0;
    let errorCount = 0;
    
    for (const resource of resources) {
      try {
        // Create column types from fields (default to 'string' for API fields)
        const columnTypes: Record<string, string> = {};
        if (resource.fields) {
          resource.fields.forEach(field => {
            columnTypes[field] = 'string'; // API fields are typically strings/objects
          });
        }

        // Create metadata for the endpoint
        const metadata: SchemaMetadata = {
          dataSourceId,
          tableName: resource.name, // Use resource name as "table name" for consistency
          columns: resource.fields || [],
          columnTypes,
          description: resource.description || `Blackbaud SKY API endpoint: ${resource.endpoint}`,
        };

        // Upsert to Pinecone
        const id = `${dataSourceId}_${resource.name}`;
        await upsertSchemaEmbedding(id, metadata);
        successCount++;
        console.log(`[Schema Vectorizer] Successfully vectorized Blackbaud resource: ${resource.name}`);
      } catch (resourceError) {
        errorCount++;
        console.error(`[Schema Vectorizer] Failed to vectorize resource ${resource.name}:`, resourceError);
        // Continue with next resource
      }
    }

    console.log(`[Schema Vectorizer] Completed Blackbaud vectorization for dataSourceId: ${dataSourceId}. Success: ${successCount}, Errors: ${errorCount}`);
    
    if (errorCount > 0 && successCount === 0) {
      throw new Error(`Failed to vectorize any resources. ${errorCount} error(s) occurred.`);
    }
    
    // Store schema information
    try {
      const { prisma } = await import("./prisma");
      const { hashSchema } = await import("./schema-sync");
      
      const resourceNames = resources.map(r => r.name);
      const columns: Record<string, string[]> = {};
      resources.forEach(resource => {
        columns[resource.name] = resource.fields || [];
      });
      
      const schemaHash = hashSchema(resourceNames, columns);
      
      // Update data source with schema hash
      const existingDataSource = await prisma.dataSource.findUnique({
        where: { id: dataSourceId },
        select: { schema: true },
      });
      
      const existingSchema = existingDataSource?.schema ? JSON.parse(existingDataSource.schema) : {};
      const updatedSchema: any = {
        resources: resourceNames,
        endpoints: resources.map(r => ({ name: r.name, endpoint: r.endpoint, fields: r.fields })),
        columns,
        hash: schemaHash,
        lastSyncAt: new Date().toISOString(),
      };
      
      // Preserve selectedTables if it exists (for consistency with DB sources)
      if ('selectedTables' in existingSchema) {
        updatedSchema.selectedTables = existingSchema.selectedTables;
      }
      
      await prisma.dataSource.update({
        where: { id: dataSourceId },
        data: {
          schema: JSON.stringify(updatedSchema),
          lastSyncAt: new Date(),
        },
      });
    } catch (hashError) {
      console.warn(`[Schema Vectorizer] Failed to store Blackbaud schema hash:`, hashError);
    }
  } catch (error) {
    console.error(`[Schema Vectorizer] Fatal error vectorizing Blackbaud schema for dataSourceId: ${dataSourceId}:`, error);
    throw error;
  }
}

