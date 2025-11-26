/**
 * Schema Synchronization Utilities
 * Detects schema changes and triggers re-vectorization
 */

import { prisma } from "./prisma";
import { vectorizeDataSourceSchema } from "./schema-vectorizer";
import { decryptConnectionString } from "./database-connectors";

interface SchemaSnapshot {
  tables: string[];
  columns: Record<string, string[]>; // table -> columns[]
  hash: string;
}

/**
 * Generate a hash of the schema for change detection
 */
export function hashSchema(tables: string[], columns: Record<string, string[]>): string {
  const schemaStr = JSON.stringify({ tables: tables.sort(), columns });
  // Simple hash
  let hash = 0;
  for (let i = 0; i < schemaStr.length; i++) {
    const char = schemaStr.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}

/**
 * Get current schema snapshot from database
 */
export async function getCurrentSchema(
  connectionString: string,
  dbType: "postgresql" | "mysql" | "sqlserver"
): Promise<SchemaSnapshot> {
  const { extractPostgreSQLSchema, extractMySQLSchema, extractSQLServerSchema } = 
    await import("./schema-vectorizer");
  
  let tables;
  if (dbType === "postgresql") {
    tables = await extractPostgreSQLSchema(connectionString);
  } else if (dbType === "mysql") {
    tables = await extractMySQLSchema(connectionString);
  } else if (dbType === "sqlserver") {
    tables = await extractSQLServerSchema(connectionString);
  } else {
    throw new Error(`Unsupported database type: ${dbType}`);
  }
  
  const tableNames = tables.map(t => t.tableName);
  const columns: Record<string, string[]> = {};
  
  tables.forEach(table => {
    columns[table.tableName] = table.columns.map(c => c.name);
  });
  
  const hash = hashSchema(tableNames, columns);
  
  return { tables: tableNames, columns, hash };
}

/**
 * Check if schema has changed and needs re-vectorization
 */
export async function checkSchemaChanges(dataSourceId: string): Promise<boolean> {
  try {
    const dataSource = await prisma.dataSource.findUnique({
      where: { id: dataSourceId },
    });
    
    if (!dataSource || !dataSource.connectionString) {
      return false;
    }
    
    // Get stored schema hash
    const storedSchema = dataSource.schema ? JSON.parse(dataSource.schema) : null;
    const storedHash = storedSchema?.hash;
    
    if (!storedHash) {
      // No stored schema, needs vectorization
      return true;
    }
    
    // Get current schema
    const connectionString = decryptConnectionString(dataSource.connectionString);
    const currentSchema = await getCurrentSchema(
      connectionString,
      dataSource.type as "postgresql" | "mysql" | "sqlserver"
    );
    
    // Compare hashes
    if (currentSchema.hash !== storedHash) {
      console.log(`[Schema Sync] Schema changed for dataSourceId: ${dataSourceId}`);
      return true;
    }
    
    return false;
  } catch (error) {
    console.error(`[Schema Sync] Error checking schema changes:`, error);
    return false;
  }
}

/**
 * Sync schema: check for changes and re-vectorize if needed
 */
export async function syncSchema(dataSourceId: string): Promise<void> {
  try {
    const needsSync = await checkSchemaChanges(dataSourceId);
    
    if (!needsSync) {
      console.log(`[Schema Sync] Schema is up to date for dataSourceId: ${dataSourceId}`);
      return;
    }
    
    console.log(`[Schema Sync] Re-vectorizing schema for dataSourceId: ${dataSourceId}`);
    
    // Fetch the LATEST data source to ensure we have the most recent selectedTables
    const dataSource = await prisma.dataSource.findUnique({
      where: { id: dataSourceId },
    });
    
    if (!dataSource || !dataSource.connectionString) {
      throw new Error("Data source not found");
    }
    
    // Parse existing schema BEFORE any updates to preserve selectedTables
    const existingSchema = dataSource.schema ? JSON.parse(dataSource.schema) : {};
    console.log('[Schema Sync] Existing schema before update:', {
      dataSourceId,
      hasSelectedTables: 'selectedTables' in existingSchema,
      selectedTables: existingSchema.selectedTables,
      hasPrimaryTable: 'primaryTable' in existingSchema,
      primaryTable: existingSchema.primaryTable,
      schemaKeys: Object.keys(existingSchema),
    });
    
    const connectionString = decryptConnectionString(dataSource.connectionString);
    
    // Get current schema and store hash
    const currentSchema = await getCurrentSchema(
      connectionString,
      dataSource.type as "postgresql" | "mysql" | "sqlserver"
    );
    
    // Re-vectorize - use selectedTables from existing schema if available
    const tablesToVectorize = existingSchema.selectedTables && Array.isArray(existingSchema.selectedTables) && existingSchema.selectedTables.length > 0
      ? existingSchema.selectedTables
      : undefined;
    
    await vectorizeDataSourceSchema(
      dataSourceId,
      connectionString,
      dataSource.type,
      tablesToVectorize // Use selectedTables from existing schema
    );
    
    const updatedSchema: any = {
      tables: currentSchema.tables,
      columns: currentSchema.columns,
      hash: currentSchema.hash,
      lastSyncAt: new Date().toISOString(),
    };
    
    // Preserve selectedTables if it exists (even if it's an empty array)
    if ('selectedTables' in existingSchema) {
      updatedSchema.selectedTables = existingSchema.selectedTables;
      console.log('[Schema Sync] Preserving selectedTables:', existingSchema.selectedTables);
    } else {
      console.log('[Schema Sync] No selectedTables found in existing schema to preserve');
    }
    
    // Preserve primaryTable if it exists
    if ('primaryTable' in existingSchema) {
      updatedSchema.primaryTable = existingSchema.primaryTable;
      console.log('[Schema Sync] Preserving primaryTable:', existingSchema.primaryTable);
    }
    
    console.log('[Schema Sync] Final schema being saved:', {
      dataSourceId,
      hasSelectedTables: 'selectedTables' in updatedSchema,
      selectedTables: updatedSchema.selectedTables,
      schemaKeys: Object.keys(updatedSchema),
    });
    
    await prisma.dataSource.update({
      where: { id: dataSourceId },
      data: {
        schema: JSON.stringify(updatedSchema),
        lastSyncAt: new Date(),
      },
    });
    
    console.log(`[Schema Sync] Schema sync completed for dataSourceId: ${dataSourceId}`);
  } catch (error) {
    console.error(`[Schema Sync] Error syncing schema:`, error);
    throw error;
  }
}


