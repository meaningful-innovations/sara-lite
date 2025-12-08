import { searchRelevantTables } from "./pinecone";
import { generateSQLFromQuery, generateNaturalLanguageSummary, generateExampleQueries, generateAPIFromQuery, openai } from "./openai";
import {
  decryptConnectionString,
  executePostgreSQLQuery,
  executeMySQLQuery,
  executeSQLServerQuery,
  getPostgreSQLTables,
  getMySQLTables,
  getSQLServerTables,
  parseConnectionString,
} from "./database-connectors";
import { executeBlackbaudQuery as executeBlackbaudAPIQuery, formatBlackbaudResponseAsTable } from "./blackbaud-connector";
import { prisma } from "./prisma";
import initSqlJs, { Database } from 'sql.js';

export interface QueryRequest {
  dataSourceId: string;
  query: string;
  conversationId?: string;
  outputType?: "natural_language" | "table" | "bar_chart" | "pie_chart";
}

export interface QueryResult {
  success: boolean;
  data?: any[];
  sql?: string;
  summary?: string;
  error?: string;
  outputType?: string;
}

export async function executeQuery(request: QueryRequest): Promise<QueryResult> {
  try {
    const { dataSourceId, query, conversationId, outputType = "natural_language" } = request;

    // Get data source
    const dataSource = await prisma.dataSource.findUnique({
      where: { id: dataSourceId },
    });

    if (!dataSource) {
      return { success: false, error: "Data source not found" };
    }

    // Check and sync schema if needed (async, non-blocking)
    if (dataSource.type !== "csv") {
      const { checkSchemaChanges } = await import("./schema-sync");
      checkSchemaChanges(dataSourceId).then(needsSync => {
        if (needsSync) {
          console.log(`[Query Engine] Schema changes detected, will sync after query`);
          // Sync in background (don't block query)
          import("./schema-sync").then(({ syncSchema }) => {
            syncSchema(dataSourceId).catch(err => {
              console.error(`[Query Engine] Background schema sync failed:`, err);
            });
          });
        }
      }).catch(err => {
        console.error(`[Query Engine] Schema check failed:`, err);
      });
    }

    // Handle CSV data sources differently
    if (dataSource.type === "csv") {
      return await executeCSVQuery(dataSource, query, outputType);
    }

    // Handle Blackbaud SKY API data sources
    if (dataSource.type === "blackbaud_sky") {
      return await executeBlackbaudQuery(dataSource, query, conversationId, outputType);
    }

    // Decrypt connection string
    const connectionString = decryptConnectionString(dataSource.connectionString!);

    // Detect exploratory questions asking for example queries
    const queryLower = query.toLowerCase();
    const isExploratoryQuestion = 
      queryLower.includes("what questions") ||
      queryLower.includes("what can i ask") ||
      queryLower.includes("what queries") ||
      queryLower.includes("example queries") ||
      queryLower.includes("sample queries") ||
      queryLower.includes("show me queries") ||
      queryLower.includes("suggest queries") ||
      queryLower.includes("what should i ask") ||
      queryLower.includes("what would you ask") ||
      (queryLower.includes("what") && queryLower.includes("ask") && queryLower.includes("database")) ||
      (queryLower.includes("what") && queryLower.includes("query") && queryLower.includes("database"));

    if (isExploratoryQuestion) {
      // Fetch full schema for all selected tables
      const dbType = dataSource.type as "postgresql" | "mysql" | "sqlserver";
      
      // Get selected tables from schema if available
      let selectedTables: string[] | undefined = undefined;
      if (dataSource.schema) {
        try {
          const schemaData = JSON.parse(dataSource.schema);
          if (schemaData.selectedTables && Array.isArray(schemaData.selectedTables)) {
            selectedTables = schemaData.selectedTables;
          }
        } catch (e) {
          // Ignore parse errors
        }
      }
      
      // Fetch all tables if no selection, or fetch selected tables
      let allTables: string[] = [];
      if (dbType === "postgresql") {
        allTables = await getPostgreSQLTables(connectionString);
      } else if (dbType === "mysql") {
        const config = dataSource.config ? JSON.parse(dataSource.config) : parseConnectionString(connectionString);
        allTables = await getMySQLTables(config);
      } else if (dbType === "sqlserver") {
        allTables = await getSQLServerTables(connectionString);
      }
      
      const tablesToUse = selectedTables && selectedTables.length > 0 
        ? selectedTables.filter(t => allTables.includes(t))
        : allTables.slice(0, 5); // Limit to 5 tables if no selection
      
      // Fetch schema details for these tables
      const { getTableColumns } = await import("./database-connectors");
      const tablesWithColumns = await Promise.all(
        tablesToUse.map(async (tableName) => {
          try {
            let columns: Array<{ name: string; type: string }> = [];
            
            if (dbType === "postgresql") {
              columns = await getTableColumns(connectionString, tableName, "postgresql");
            } else if (dbType === "mysql") {
              const mysql = await import("mysql2/promise");
              const config = dataSource.config ? JSON.parse(dataSource.config) : parseConnectionString(connectionString);
              const connection = await mysql.createConnection(config);
              try {
                const [rows] = await connection.query(`
                  SELECT column_name, data_type
                  FROM information_schema.columns
                  WHERE table_schema = ?
                  AND table_name = ?
                  ORDER BY ordinal_position
                `, [config.database, tableName]);
                columns = (rows as Array<{ COLUMN_NAME?: string; column_name?: string; DATA_TYPE?: string; data_type?: string }>).map((row) => ({
                  name: row.COLUMN_NAME || row.column_name || "",
                  type: row.DATA_TYPE || row.data_type || "",
                }));
              } finally {
                await connection.end();
              }
            } else if (dbType === "sqlserver") {
              const { parseSQLServerConnectionString } = await import("./database-connectors");
              const sql = await import("mssql");
              const config = parseSQLServerConnectionString(connectionString);
              const pool = await sql.connect(config);
              try {
                const escapedTableName = tableName.replace(/'/g, "''");
                const result = await pool.request().query(`
                  SELECT COLUMN_NAME, DATA_TYPE
                  FROM INFORMATION_SCHEMA.COLUMNS
                  WHERE TABLE_NAME = '${escapedTableName}'
                  ORDER BY ORDINAL_POSITION
                `);
                columns = result.recordset.map((row: any) => ({
                  name: row.COLUMN_NAME || "",
                  type: row.DATA_TYPE || "",
                }));
              } finally {
                await pool.close();
              }
            }
            
            return { tableName, columns };
          } catch (error) {
            console.error(`[Query Engine] Error fetching columns for table ${tableName}:`, error);
            return { tableName, columns: [] };
          }
        })
      );
      
      // Build schema context
      let schemaContext = "TABLES AND COLUMNS:\n\n";
      tablesWithColumns.forEach(({ tableName, columns }) => {
        schemaContext += `Table: ${tableName}\n`;
        schemaContext += `Columns:\n`;
        columns.forEach(col => {
          schemaContext += `  - ${col.name} (${col.type})\n`;
        });
        schemaContext += "\n";
      });
      
      // Detect relationships (common column names across tables)
      const columnNamesByTable: Record<string, Set<string>> = {};
      tablesWithColumns.forEach(({ tableName, columns }) => {
        columnNamesByTable[tableName] = new Set(columns.map(c => c.name.toLowerCase()));
      });
      
      const relationships: string[] = [];
      const tableNames = Object.keys(columnNamesByTable);
      for (let i = 0; i < tableNames.length; i++) {
        for (let j = i + 1; j < tableNames.length; j++) {
          const table1 = tableNames[i];
          const table2 = tableNames[j];
          const cols1 = columnNamesByTable[table1];
          const cols2 = columnNamesByTable[table2];
          
          // Find common columns (potential join keys)
          const commonCols = Array.from(cols1).filter(col => cols2.has(col));
          if (commonCols.length > 0) {
            relationships.push(`${table1} and ${table2} can be joined on: ${commonCols.join(", ")}`);
          }
        }
      }
      
      if (relationships.length > 0) {
        schemaContext += "RELATIONSHIPS:\n";
        relationships.forEach(rel => {
          schemaContext += `- ${rel}\n`;
        });
        schemaContext += "\n";
      }
      
      // Generate example queries
      const exampleQueries = await generateExampleQueries(schemaContext);
      
      // Format response
      const summary = `Here are ${exampleQueries.length} example questions you can ask about your database:\n\n${exampleQueries.map((q, i) => `${i + 1}. ${q}`).join('\n\n')}\n\nYou can copy any of these questions and ask SARA to answer them, or modify them to suit your specific needs.`;
      
      return {
        success: true,
        data: exampleQueries.map((q, i) => ({ query: q, number: i + 1 })),
        summary,
        outputType: "natural_language",
      };
    }

    // Get relevant tables using vector search
    // Increase topK if query mentions names/people/entities (might need JOINs)
    const needsJoin = queryLower.includes('name') || queryLower.includes('person') || 
                     queryLower.includes('donor') || queryLower.includes('user') || 
                     queryLower.includes('customer') || queryLower.includes('who') ||
                     queryLower.includes('their') || queryLower.includes('mention');
    const initialTopK = needsJoin ? 8 : 5; // Get more tables if JOIN might be needed
    
    let relevantTables = await searchRelevantTables(query, dataSourceId, initialTopK);

    // Fallback: If no tables found from Pinecone, fetch all tables directly from database
    // This handles cases where schema hasn't been vectorized yet
    if (relevantTables.length === 0) {
      console.log(`[Query Engine] No tables found in Pinecone for dataSourceId: ${dataSourceId}. Fetching directly from database...`);
      
      try {
        const dbType = dataSource.type as "postgresql" | "mysql" | "sqlserver";
        let tableNames: string[] = [];
        
        if (dbType === "postgresql") {
          tableNames = await getPostgreSQLTables(connectionString);
        } else if (dbType === "mysql") {
          const config = dataSource.config ? JSON.parse(dataSource.config) : parseConnectionString(connectionString);
          tableNames = await getMySQLTables(config);
        } else if (dbType === "sqlserver") {
          tableNames = await getSQLServerTables(connectionString);
        }
        
        if (tableNames.length === 0) {
          return {
            success: false,
            error: "No tables found in the database. Please ensure your database has tables and try again.",
          };
        }
        
        // Fetch column information for the tables
        const tablesWithColumns = await Promise.all(
          tableNames.slice(0, 3).map(async (tableName) => {
            try {
              let columns: Array<{ name: string; type: string }> = [];
              
              if (dbType === "postgresql") {
                const { getTableColumns } = await import("./database-connectors");
                columns = await getTableColumns(connectionString, tableName, "postgresql");
              } else if (dbType === "mysql") {
                // For MySQL, use the stored config if available, otherwise parse connection string
                const mysql = await import("mysql2/promise");
                const config = dataSource.config ? JSON.parse(dataSource.config) : parseConnectionString(connectionString);
                const connection = await mysql.createConnection(config);
                try {
                  const [rows] = await connection.query(`
                    SELECT column_name, data_type
                    FROM information_schema.columns
                    WHERE table_schema = ?
                    AND table_name = ?
                    ORDER BY ordinal_position
                  `, [config.database, tableName]);
                  columns = (rows as Array<{ COLUMN_NAME?: string; column_name?: string; DATA_TYPE?: string; data_type?: string }>).map((row) => ({
                    name: row.COLUMN_NAME || row.column_name || "",
                    type: row.DATA_TYPE || row.data_type || "",
                  }));
                } finally {
                  await connection.end();
                }
              } else if (dbType === "sqlserver") {
                // For SQL Server, we need to query directly
                const { parseSQLServerConnectionString } = await import("./database-connectors");
                const sql = await import("mssql");
                const config = parseSQLServerConnectionString(connectionString);
                const pool = await sql.connect(config);
                try {
                  const escapedTableName = tableName.replace(/'/g, "''");
                  const result = await pool.request().query(`
                    SELECT COLUMN_NAME, DATA_TYPE
                    FROM INFORMATION_SCHEMA.COLUMNS
                    WHERE TABLE_NAME = '${escapedTableName}'
                    ORDER BY ORDINAL_POSITION
                  `);
                  columns = result.recordset.map((row: any) => ({
                    name: row.COLUMN_NAME,
                    type: row.DATA_TYPE,
                  }));
                } finally {
                  await pool.close();
                }
              }
              
              return {
                dataSourceId,
                tableName,
                columns: columns.map(c => c.name),
                columnTypes: columns.reduce((acc, c) => {
                  acc[c.name] = c.type;
                  return acc;
                }, {} as Record<string, string>),
              };
            } catch (error) {
              console.error(`[Query Engine] Error fetching columns for table ${tableName}:`, error);
              return {
                dataSourceId,
                tableName,
                columns: [],
                columnTypes: {},
              };
            }
          })
        );
        
        relevantTables = tablesWithColumns;
        
        console.log(`[Query Engine] Using fallback: Found ${tableNames.length} tables, fetched schema for ${relevantTables.length} tables`);
      } catch (error) {
        console.error(`[Query Engine] Error fetching tables directly:`, error);
        return {
          success: false,
          error: "No relevant tables found and unable to fetch tables from database. The schema may not be vectorized yet. Please wait a moment and try again, or reconnect your data source.",
        };
      }
    }

    // Build schema context with database-specific formatting
    const dbType = dataSource.type as "postgresql" | "mysql" | "sqlserver";
    
    // Identify potential join keys (columns that might link tables)
    // Improved detection: check for exact matches and common patterns
    const idColumns = new Map<string, string[]>(); // column name -> list of tables that have it
    const columnOccurrences = new Map<string, string[]>(); // column name -> tables
    
    // First pass: collect all column occurrences
    relevantTables.forEach(table => {
      table.columns.forEach(col => {
        if (!columnOccurrences.has(col)) {
          columnOccurrences.set(col, []);
        }
        columnOccurrences.get(col)!.push(table.tableName);
      });
    });
    
    // Second pass: identify likely join keys
    columnOccurrences.forEach((tables, column) => {
      if (tables.length > 1) {
        // Column appears in multiple tables - potential join key
        const colLower = column.toLowerCase();
        
        // Check for common ID/key patterns
        const isIdPattern = colLower.includes('id') || 
                           colLower.includes('key') ||
                           colLower.includes('code') ||
                           colLower.includes('ref') ||
                           colLower.includes('fk') ||
                           colLower.endsWith('_id') ||
                           colLower.endsWith('_key') ||
                           colLower.endsWith('_code');
        
        // Also check if column name matches table name pattern (e.g., "user_id" in "users" table)
        const matchesTableName = tables.some(tableName => {
          const tableLower = tableName.toLowerCase();
          return colLower.includes(tableLower) || tableLower.includes(colLower.replace(/_id|_key|_code$/, ''));
        });
        
        if (isIdPattern || matchesTableName) {
          idColumns.set(column, tables);
        }
      }
    });
    
    // Build relationship hints
    const relationshipHints: string[] = [];
    idColumns.forEach((tables, column) => {
      if (tables.length > 1) {
        // This column appears in multiple tables - likely a join key
        relationshipHints.push(`Column "${column}" appears in tables: ${tables.join(", ")} - these tables can be JOINed using this column`);
      }
    });
    
    const schemaContext = relevantTables
      .map((table) => {
        let context = "";
        if (dbType === "sqlserver") {
          // SQL Server: use bracket notation
          context = `Table: [${table.tableName}]\n`;
          context += `Columns: ${table.columns.map(c => `[${c}]`).join(", ")}\n`;
        } else if (dbType === "mysql") {
          // MySQL: use backtick notation
          context = `Table: \`${table.tableName}\`\n`;
          context += `Columns: ${table.columns.map(c => `\`${c}\``).join(", ")}\n`;
        } else {
          // PostgreSQL: use double quotes
          context = `Table: "${table.tableName}"\n`;
          context += `Columns: ${table.columns.map(c => `"${c}"`).join(", ")}\n`;
        }
        context += `Types: ${JSON.stringify(table.columnTypes)}\n`;
        if (table.sampleValues) {
          context += `Sample Values: ${JSON.stringify(table.sampleValues)}\n`;
        }
        
        // Add hints about name columns
        const nameColumns = table.columns.filter(c => {
          const cLower = c.toLowerCase();
          return cLower.includes('name') || cLower.includes('fullname') || cLower.includes('title') || 
                 cLower.includes('label') || cLower.includes('display');
        });
        if (nameColumns.length > 0) {
          context += `Name/Display Columns: ${nameColumns.join(", ")}\n`;
        }
        
        return context;
      })
      .join("\n\n") + 
      (relationshipHints.length > 0 ? `\n\nRELATIONSHIPS:\n${relationshipHints.join("\n")}\n` : "");

    // Get conversation history if available
    let conversationHistory = "";
    if (conversationId) {
      const messages = await prisma.message.findMany({
        where: { conversationId },
        orderBy: { createdAt: "desc" },
        take: 5,
      });
      conversationHistory = messages
        .reverse()
        .map((m) => `${m.role}: ${m.content}`)
        .join("\n");
    }

    // Collect all valid column names from schema
    const allValidColumns = new Set<string>();
    relevantTables.forEach(table => {
      table.columns.forEach(col => {
        allValidColumns.add(col.toLowerCase());
      });
    });

    // Generate SQL query with retry mechanism
    let sqlQuery = "";
    let results: any[] = [];
    let retryCount = 0;
    const maxRetries = 2;
    
    while (retryCount <= maxRetries) {
      sqlQuery = await generateSQLFromQuery(query, schemaContext, conversationHistory, dbType, relevantTables);
      
      console.log(`[Query Engine] Database Type: ${dbType}`);
      console.log(`[Query Engine] Generated SQL (attempt ${retryCount + 1}): ${sqlQuery}`);

      // Validate SQL (comprehensive check)
      const { validateSQL, sanitizeSQL } = await import("./sql-validator");
      const validation = validateSQL(sqlQuery);
      if (!validation.valid) {
        if (retryCount < maxRetries) {
          console.log(`[Query Engine] SQL validation failed: ${validation.error}, retrying...`);
          conversationHistory += `\nPrevious SQL attempt failed validation: ${validation.error}. Generate a valid SELECT query only.`;
          retryCount++;
          continue;
        }
        return {
          success: false,
          error: validation.error || "Invalid SQL query",
        };
      }
      
      // Sanitize SQL
      sqlQuery = sanitizeSQL(sqlQuery);

      // Extract column names from SQL query (for ORDER BY, GROUP BY, WHERE clauses)
      // This is a simple check - extract identifiers that might be columns
      const columnMatches = sqlQuery.match(/(?:ORDER\s+BY|GROUP\s+BY|WHERE|SELECT|HAVING)[\s\S]*?([`"\[\w]+)/gi);
      let hasInvalidColumn = false;
      let invalidColumn = "";
      
      if (columnMatches) {
        // Extract potential column names (remove quotes, backticks, brackets)
        const potentialColumns = sqlQuery.match(/(?:ORDER\s+BY|GROUP\s+BY|WHERE|HAVING)\s+[^,;]+/gi);
        if (potentialColumns) {
          for (const clause of potentialColumns) {
            // Extract identifiers from the clause
            const identifiers = clause.match(/(?:`([^`]+)`|"([^"]+)"|\[([^\]]+)\]|(\w+))/gi);
            if (identifiers) {
              for (const ident of identifiers) {
                // Clean up the identifier
                const cleanIdent = ident.replace(/[`"\[\]]/g, '').toLowerCase();
                // Skip SQL keywords and functions
                const sqlKeywords = ['order', 'by', 'group', 'where', 'having', 'desc', 'asc', 'and', 'or', 'not', 'in', 'like', 'is', 'null', 'count', 'sum', 'avg', 'max', 'min', 'select', 'from', 'limit', 'top', 'as'];
                if (!sqlKeywords.includes(cleanIdent) && cleanIdent.length > 0 && !allValidColumns.has(cleanIdent)) {
                  // Check if it's a number or function call
                  if (!/^\d+$/.test(cleanIdent) && !cleanIdent.includes('(')) {
                    hasInvalidColumn = true;
                    invalidColumn = cleanIdent;
                    break;
                  }
                }
              }
            }
            if (hasInvalidColumn) break;
          }
        }
      }

      // Execute query
      try {
        if (dataSource.type === "postgresql") {
          results = await executePostgreSQLQuery(connectionString, sqlQuery);
        } else if (dataSource.type === "mysql") {
          const config = dataSource.config ? JSON.parse(dataSource.config) : parseConnectionString(connectionString);
          results = await executeMySQLQuery(config, sqlQuery);
        } else if (dataSource.type === "sqlserver") {
          results = await executeSQLServerQuery(connectionString, sqlQuery);
        }
        
        // If execution succeeded, break out of retry loop
        break;
      } catch (error: any) {
        console.error(`[Query Engine] Execution error for ${dbType}:`, error);
        console.error(`[Query Engine] Failed SQL: ${sqlQuery}`);
        
        const errorMessage = error?.message || String(error);
        const sqlMessage = error?.sqlMessage || '';
        
        // Check for various error types that can be retried
        const isColumnError = error?.code === 'ER_BAD_FIELD_ERROR' || 
                             errorMessage.includes('Unknown column') ||
                             (errorMessage.includes('column') && errorMessage.includes('does not exist'));
        
        const isTableError = errorMessage.includes('Table') && 
                            (errorMessage.includes('doesn\'t exist') || errorMessage.includes('does not exist'));
        
        const isTypeError = errorMessage.includes('type') || 
                           errorMessage.includes('cannot be cast') ||
                           errorMessage.includes('invalid input syntax');
        
        const isSyntaxError = errorMessage.includes('syntax error') ||
                             errorMessage.includes('Syntax error') ||
                             error?.code === '42601'; // PostgreSQL syntax error
        
        // MariaDB/MySQL specific: LIMIT in subquery with IN/ANY/ALL/SOME
        const isMariaDBLimitError = error?.code === 'ER_NOT_SUPPORTED_YET' || 
                                   sqlMessage.includes('LIMIT & IN/ALL/ANY/SOME subquery') ||
                                   (errorMessage.includes('LIMIT') && errorMessage.includes('subquery'));
        
        // Retry for recoverable errors
        if (retryCount < maxRetries && (isColumnError || isTableError || isTypeError || isSyntaxError || isMariaDBLimitError)) {
          const errorType = isColumnError ? 'Column' : 
                           isTableError ? 'Table' : 
                           isTypeError ? 'Type' : 
                           isMariaDBLimitError ? 'MariaDB LIMIT' : 
                           'Syntax';
          console.log(`[Query Engine] ${errorType} error detected, retrying...`);
          
          let errorContext = `\nPrevious SQL attempt failed: ${errorMessage}.`;
          if (isColumnError) {
            errorContext += ` The column "${invalidColumn || 'unknown'}" does not exist in the schema. Only use columns from the schema.`;
          } else if (isTableError) {
            errorContext += ` The table does not exist. Only use tables from the schema context.`;
          } else if (isTypeError) {
            errorContext += ` There was a data type mismatch. Check column types in the schema and use appropriate type conversions.`;
          } else if (isMariaDBLimitError) {
            errorContext += ` MariaDB/MySQL does not support LIMIT inside subqueries with IN/ANY/ALL/SOME. Use a JOIN or derived table instead. Example: Instead of "WHERE id IN (SELECT id FROM table LIMIT 10)", use "JOIN (SELECT id FROM table LIMIT 10) sub ON table.id = sub.id" or similar JOIN syntax.`;
          } else if (isSyntaxError) {
            errorContext += ` There was a SQL syntax error. Review the database-specific syntax rules.`;
          }
          
          conversationHistory += errorContext;
          retryCount++;
          continue;
        }
        
        // If it's not a retryable error or we've exhausted retries, return error
        return {
          success: false,
          error: `Query execution failed: ${errorMessage}`,
        };
      }
    }

    // Generate natural language summary only for natural_language output type
    let summary = "";
    if (outputType === "natural_language") {
      summary = await generateNaturalLanguageSummary(query, sqlQuery, results);
    }

    return {
      success: true,
      data: results,
      sql: sqlQuery,
      summary,
      outputType,
    };
  } catch (error) {
    console.error("Query execution error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Query execution failed",
    };
  }
}

// Helper function to calculate correlation coefficient
function calculateCorrelation(x: number[], y: number[]): number {
  if (x.length !== y.length || x.length === 0) return 0;
  
  const n = x.length;
  const sumX = x.reduce((a, b) => a + b, 0);
  const sumY = y.reduce((a, b) => a + b, 0);
  const sumXY = x.reduce((sum, xi, i) => sum + xi * y[i], 0);
  const sumX2 = x.reduce((sum, xi) => sum + xi * xi, 0);
  const sumY2 = y.reduce((sum, yi) => sum + yi * yi, 0);
  
  const numerator = n * sumXY - sumX * sumY;
  const denominator = Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY));
  
  return denominator === 0 ? 0 : numerator / denominator;
}

// Helper function to calculate statistics for numeric columns
function calculateStats(values: number[]): { min: number; max: number; avg: number; median: number; stdDev: number } {
  if (values.length === 0) return { min: 0, max: 0, avg: 0, median: 0, stdDev: 0 };
  
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const median = sorted.length % 2 === 0
    ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : sorted[Math.floor(sorted.length / 2)];
  
  const variance = values.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / values.length;
  const stdDev = Math.sqrt(variance);
  
  return { min, max, avg, median, stdDev };
}

async function executeCSVQueryWithRAG(
  dataSource: any,
  query: string,
  sampleData: any[],
  headers: string[]
): Promise<QueryResult> {
  try {
    // Step 1: Semantic search to find relevant columns
    const relevantTables = await searchRelevantTables(query, dataSource.id, 3);
    
    // Build comprehensive context about the data
    let context = `Dataset: ${dataSource.name}\n`;
    context += `Total Records: ${sampleData.length}\n`;
    context += `All Columns: ${headers.join(", ")}\n\n`;
    
    // Add detailed statistics for numeric columns
    context += `Column Statistics:\n`;
    headers.forEach(col => {
      const values = sampleData.map(row => {
        const val = row[col];
        if (val === null || val === undefined || val === '') return null;
        const num = Number(val);
        return isNaN(num) ? null : num;
      }).filter((v): v is number => v !== null);
      
      if (values.length > 0) {
        const stats = calculateStats(values);
        context += `- ${col}: Min=${stats.min.toFixed(2)}, Max=${stats.max.toFixed(2)}, Avg=${stats.avg.toFixed(2)}, Median=${stats.median.toFixed(2)}, StdDev=${stats.stdDev.toFixed(2)} (${values.length} numeric values)\n`;
      } else {
        // For non-numeric columns, show sample values
        const sampleValues = sampleData.map(row => row[col]).filter(Boolean).slice(0, 10);
        const uniqueValues = [...new Set(sampleValues)];
        context += `- ${col}: ${uniqueValues.length} unique values, samples: ${uniqueValues.slice(0, 5).join(", ")}${uniqueValues.length > 5 ? "..." : ""}\n`;
      }
    });
    
    // Check if query asks about correlation
    const lowerQuery = query.toLowerCase();
    const isCorrelationQuery = lowerQuery.includes("correlation") || 
                               lowerQuery.includes("relationship") ||
                               lowerQuery.includes("related") ||
                               lowerQuery.includes("associate");
    
    if (isCorrelationQuery) {
      // Find numeric columns mentioned in query (with fuzzy matching)
      const mentionedColumns: string[] = [];
      const queryWords = lowerQuery.split(/\s+/).filter(w => w.length > 2);
      
      headers.forEach(col => {
        const colLower = col.toLowerCase();
        // Direct match
        if (lowerQuery.includes(colLower)) {
          const values = sampleData.map(row => {
            const val = row[col];
            if (val === null || val === undefined || val === '') return null;
            const num = Number(val);
            return isNaN(num) ? null : num;
          }).filter((v): v is number => v !== null);
          if (values.length > 0) {
            mentionedColumns.push(col);
          }
        } else {
          // Fuzzy match: check if key words from query match column name
          // e.g., "years of experience" might match "experience_years" or "years_experience"
          const colWords = colLower.split(/[_\s-]+/);
          const hasMatch = queryWords.some(qw => 
            colWords.some(cw => cw.includes(qw) || qw.includes(cw))
          );
          
          if (hasMatch) {
            const values = sampleData.map(row => {
              const val = row[col];
              if (val === null || val === undefined || val === '') return null;
              const num = Number(val);
              return isNaN(num) ? null : num;
            }).filter((v): v is number => v !== null);
            if (values.length > 0) {
              mentionedColumns.push(col);
            }
          }
        }
      });
      
      // If we found columns, also try to find all numeric columns if query is very general
      if (mentionedColumns.length < 2) {
        // Get all numeric columns as candidates
        const allNumericColumns = headers.filter(col => {
          const values = sampleData.map(row => {
            const val = row[col];
            if (val === null || val === undefined || val === '') return null;
            const num = Number(val);
            return isNaN(num) ? null : num;
          }).filter((v): v is number => v !== null);
          return values.length > sampleData.length * 0.5; // At least 50% numeric
        });
        
        console.log(`[RAG] All numeric columns found:`, allNumericColumns);
        console.log(`[RAG] Query words:`, queryWords);
        
        // Add numeric columns that seem relevant based on query keywords
        allNumericColumns.forEach(col => {
          if (!mentionedColumns.includes(col)) {
            const colLower = col.toLowerCase();
            // Check if column name contains any query keywords
            const isRelevant = queryWords.some(qw => 
              colLower.includes(qw) || 
              (qw.includes('year') && (colLower.includes('year') || colLower.includes('experience'))) ||
              (qw.includes('satisfaction') && colLower.includes('satisfaction')) ||
              (qw.includes('score') && colLower.includes('score')) ||
              (qw.includes('experience') && (colLower.includes('experience') || colLower.includes('year')))
            );
            
            if (isRelevant) {
              console.log(`[RAG] Adding relevant column: ${col}`);
              mentionedColumns.push(col);
            }
          }
        });
        
        // If still less than 2 columns, try to match based on common patterns
        if (mentionedColumns.length < 2 && allNumericColumns.length >= 2) {
          // Check for common column name patterns
          const experienceCol = allNumericColumns.find(col => 
            col.toLowerCase().includes('experience') || 
            col.toLowerCase().includes('year') ||
            col.toLowerCase().includes('tenure')
          );
          const satisfactionCol = allNumericColumns.find(col => 
            col.toLowerCase().includes('satisfaction') || 
            col.toLowerCase().includes('score') ||
            col.toLowerCase().includes('rating')
          );
          
          if (experienceCol && !mentionedColumns.includes(experienceCol)) {
            mentionedColumns.push(experienceCol);
            console.log(`[RAG] Added experience column: ${experienceCol}`);
          }
          if (satisfactionCol && !mentionedColumns.includes(satisfactionCol)) {
            mentionedColumns.push(satisfactionCol);
            console.log(`[RAG] Added satisfaction column: ${satisfactionCol}`);
          }
        }
      }
      
      // Calculate correlations between mentioned columns
      console.log(`[RAG] Correlation query detected. Found columns:`, mentionedColumns);
      if (mentionedColumns.length >= 2) {
        context += `\n═══════════════════════════════════════════════════════════\n`;
        context += `CORRELATION ANALYSIS (REQUIRED TO USE IN ANSWER):\n`;
        context += `═══════════════════════════════════════════════════════════\n`;
        for (let i = 0; i < mentionedColumns.length; i++) {
          for (let j = i + 1; j < mentionedColumns.length; j++) {
            const col1 = mentionedColumns[i];
            const col2 = mentionedColumns[j];
            
            const pairs = sampleData
              .map(row => {
                const v1 = Number(row[col1]);
                const v2 = Number(row[col2]);
                if (isNaN(v1) || isNaN(v2)) return null;
                return [v1, v2] as [number, number];
              })
              .filter((p): p is [number, number] => p !== null);
            
            if (pairs.length > 0) {
              const x = pairs.map(p => p[0]);
              const y = pairs.map(p => p[1]);
              const correlation = calculateCorrelation(x, y);
              console.log(`[RAG] Calculated correlation between ${col1} and ${col2}: ${correlation.toFixed(4)}`);
              
              // Add interpretation
              let strength = "weak";
              if (Math.abs(correlation) > 0.7) strength = "strong";
              else if (Math.abs(correlation) > 0.4) strength = "moderate";
              
              const direction = correlation > 0 ? "positive" : "negative";
              const isSignificant = Math.abs(correlation) > 0.2; // Consider > 0.2 as potentially significant
              
              context += `\nCORRELATION: ${col1} vs ${col2}\n`;
              context += `  Correlation Coefficient: ${correlation.toFixed(4)}\n`;
              context += `  Strength: ${strength}\n`;
              context += `  Direction: ${direction}\n`;
              context += `  Data Points: ${pairs.length}\n`;
              context += `  Significance: ${isSignificant ? "YES - There IS a correlation" : "NO - No significant correlation"}\n`;
              
              // Add stats for both columns
              const stats1 = calculateStats(x);
              const stats2 = calculateStats(y);
              context += `\n  ${col1} Statistics: Avg=${stats1.avg.toFixed(2)}, Min=${stats1.min.toFixed(2)}, Max=${stats1.max.toFixed(2)}\n`;
              context += `  ${col2} Statistics: Avg=${stats2.avg.toFixed(2)}, Min=${stats2.min.toFixed(2)}, Max=${stats2.max.toFixed(2)}\n`;
            }
          }
        }
        context += `\n═══════════════════════════════════════════════════════════\n`;
        context += `END OF CORRELATION ANALYSIS\n`;
        context += `═══════════════════════════════════════════════════════════\n\n`;
      }
    }
    
    // Add sample data (more rows for better analysis)
    context += `\nSample Data (first 50 rows):\n`;
    context += JSON.stringify(sampleData.slice(0, 50), null, 2);
    
    if (relevantTables.length > 0) {
      context += `\n\nRelevant Schema Information:\n`;
      relevantTables.forEach(table => {
        context += `- ${table.tableName}: ${table.columns.join(", ")}\n`;
      });
    }

    // Step 2: Use OpenAI to generate detailed analytical answer
    const hasCorrelationData = context.includes("CORRELATION ANALYSIS");
    
    let systemPrompt = `You are an expert data analyst. Your role is to provide detailed, accurate, and actionable insights based on the provided dataset.

CRITICAL REQUIREMENTS:
1. ALWAYS use the exact correlation coefficients provided in the "Correlation Analysis" section if present.
2. NEVER say "further analysis is needed" if correlation data is already provided - use it!
3. Always cite specific numbers, statistics, and data points from the context.
4. Provide actionable insights, not vague descriptions.
5. Be specific - use actual values from the data, not vague statements like "varies" or "indicates".
6. Structure your response clearly.`;

    if (hasCorrelationData) {
      systemPrompt += `\n\nSPECIAL INSTRUCTIONS FOR CORRELATION QUESTIONS:
- Start your answer with a direct statement: "Yes, there is a [strong/moderate/weak] [positive/negative] correlation" OR "No, there is no significant correlation"
- Immediately state the correlation coefficient (e.g., "The correlation coefficient is 0.7234")
- Explain what this means in practical terms
- Reference the specific columns being compared
- Include supporting statistics (averages, ranges) for both variables
- DO NOT say "further analysis needed" - the analysis is already done!`;
    }

    let userPrompt = `Dataset Context:\n${context}\n\nUser Question: ${query}\n\n`;
    
    if (hasCorrelationData) {
      userPrompt += `IMPORTANT: The correlation analysis has already been calculated and is shown in the "Correlation Analysis" section above. 
You MUST use these exact correlation coefficients in your answer. Start with a definitive statement about whether there is a correlation, 
then provide the correlation coefficient, interpret its strength and direction, and explain what it means practically.`;
    } else {
      userPrompt += `Provide a comprehensive, detailed answer with specific statistics and actionable insights. Use actual numbers from the data.`;
    }

    const response = await openai.chat.completions.create({
      model: "gpt-3.5-turbo",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: 0.3, // Lower temperature for more accurate, consistent responses
      max_tokens: 1000, // Increased for more detailed responses
    });

    const summary = response.choices[0].message.content?.trim() || "Unable to generate answer.";

    // Return relevant data subset for reference (more rows)
    const relevantData = sampleData.slice(0, 50);

    return {
      success: true,
      data: relevantData,
      summary,
      outputType: "natural_language",
    };
  } catch (error) {
    console.error("CSV RAG query error:", error);
    // Fallback to basic summary
    return {
      success: true,
      data: sampleData.slice(0, 20),
      summary: `I found ${sampleData.length} records in the dataset with columns: ${headers.join(", ")}. The data includes various entries across these fields.`,
      outputType: "natural_language",
    };
  }
}

/**
 * Build schema context for CSV data to enable SQL generation
 */
function buildCSVSchemaContext(dataSourceName: string, headers: string[], sampleData: any[]): string {
  let context = `Schema for table "${dataSourceName}":\n\n`;
  context += `Columns:\n`;
  
  headers.forEach(header => {
    // Check if column is numeric by sampling values
    const sampleValues = sampleData.slice(0, 20).map(row => row[header]).filter(v => v !== null && v !== undefined && v !== '');
    const numericCount = sampleValues.filter(v => {
      const num = typeof v === 'string' ? parseFloat(v.replace(/[^0-9.-]/g, '')) : Number(v);
      return !isNaN(num) && isFinite(num);
    }).length;
    const isNumeric = numericCount / Math.max(sampleValues.length, 1) >= 0.7;
    const type = isNumeric ? 'NUMERIC' : 'TEXT';
    
    context += `- "${header}" (${type})\n`;
  });
  
  context += `\nTotal rows: ${sampleData.length}\n`;
  context += `\nNote: This is a CSV dataset. All data is stored in a single table.`;
  
  return context;
}

async function executeCSVQuery(
  dataSource: any,
  query: string,
  outputType: string
): Promise<QueryResult> {
  try {
    const config = JSON.parse(dataSource.config || "{}");
    const sampleData = config.sampleData || [];
    const headers = config.headers || [];

    if (!sampleData || sampleData.length === 0 || !headers || headers.length === 0) {
      return {
        success: false,
        error: "CSV data is empty or invalid",
      };
    }

    const lowerQuery = query.toLowerCase();

    // Detect meta-questions - ALWAYS use RAG for these regardless of output type
    const isMetaQuestion = 
      lowerQuery.includes("what questions") ||
      lowerQuery.includes("what can i ask") ||
      lowerQuery.includes("what columns") ||
      lowerQuery.includes("what fields") ||
      lowerQuery.includes("show me the columns") ||
      lowerQuery.includes("describe") ||
      lowerQuery.includes("schema") ||
      lowerQuery.includes("structure") ||
      lowerQuery.includes("tell me about") ||
      lowerQuery.includes("explain");

    if (isMetaQuestion) {
      // Use RAG for meta questions - let AI explain naturally
      return await executeCSVQueryWithRAG(dataSource, query, sampleData, headers);
    }

    // For NATURAL LANGUAGE output, use RAG (OpenAI + semantic search)
    if (outputType === "natural_language") {
      return await executeCSVQueryWithRAG(dataSource, query, sampleData, headers);
    }

    // For TABLE/BAR/PIE, use SQL.js to execute SQL queries
    console.log(`[CSV SQL] Starting SQL.js execution for outputType: ${outputType}, query: ${query.substring(0, 50)}...`);
    try {
      // 1. Build schema context for SQL generation
      const schemaContext = buildCSVSchemaContext(dataSource.name, headers, sampleData);
      console.log(`[CSV SQL] Schema context built, headers: ${headers.length}, sampleData rows: ${sampleData.length}`);
      
      // 2. Get relevant tables info for SQL generation (single table for CSV)
      const relevantTables = [{
        tableName: dataSource.name,
        columns: headers
      }];
      
      // 3. Generate SQL using existing function (use PostgreSQL syntax as SQL.js supports it)
      let sqlQuery = "";
      let retryCount = 0;
      const maxRetries = 2;
      let conversationHistory = "";
      
      while (retryCount <= maxRetries) {
        try {
          sqlQuery = await generateSQLFromQuery(
            query,
            schemaContext,
            conversationHistory,
            "postgresql", // SQL.js supports PostgreSQL-like syntax
            relevantTables
          );
          
          console.log(`[CSV SQL] Generated SQL (attempt ${retryCount + 1}): ${sqlQuery}`);
          
          // Validate SQL
          const { validateSQL, sanitizeSQL } = await import("./sql-validator");
          const validation = validateSQL(sqlQuery);
          if (!validation.valid) {
            if (retryCount < maxRetries) {
              console.log(`[CSV SQL] Validation failed: ${validation.error}, retrying...`);
              conversationHistory += `\nPrevious SQL attempt failed validation: ${validation.error}. Generate a valid SELECT query only.`;
              retryCount++;
              continue;
            }
            throw new Error(validation.error || "Invalid SQL query");
          }
          
          sqlQuery = sanitizeSQL(sqlQuery);
          break; // Success, exit retry loop
        } catch (error) {
          if (retryCount < maxRetries) {
            retryCount++;
            conversationHistory += `\nPrevious SQL generation failed: ${error instanceof Error ? error.message : String(error)}. Try again.`;
            continue;
          }
          throw error;
        }
      }

      // 4. Load SQL.js
      // For Next.js server-side, we need to handle WASM file loading
      const path = await import('path');
      const fs = await import('fs');
      const wasmPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      console.log(`[CSV SQL] Initializing SQL.js with WASM path: ${wasmPath}`);
      
      let SQL: any;
      try {
        // For Node.js, we can read the WASM file and pass it directly
        if (fs.existsSync(wasmPath)) {
          const wasmBinary = fs.readFileSync(wasmPath);
          SQL = await initSqlJs({
            wasmBinary
          });
          console.log("[CSV SQL] SQL.js initialized with WASM binary");
        } else {
          // Fallback: try with locateFile
          console.log("[CSV SQL] WASM file not found, trying locateFile approach");
          SQL = await initSqlJs({
            locateFile: (file: string) => {
              if (file.endsWith('.wasm')) {
                return wasmPath;
              }
              const filePath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', file);
              return filePath;
            }
          });
          console.log("[CSV SQL] SQL.js initialized with locateFile");
        }
      } catch (initError) {
        console.error("[CSV SQL] SQL.js initialization error:", initError);
        // Try without any options as final fallback
        try {
          SQL = await initSqlJs();
          console.log("[CSV SQL] SQL.js initialized without options");
        } catch (fallbackError) {
          console.error("[CSV SQL] SQL.js fallback initialization failed:", fallbackError);
          throw new Error(`Failed to initialize SQL.js: ${initError instanceof Error ? initError.message : String(initError)}. Fallback also failed: ${fallbackError instanceof Error ? fallbackError.message : String(fallbackError)}`);
        }
      }

      // 5. Create in-memory database
      console.log("[CSV SQL] Creating in-memory database");
      const db = new SQL.Database();

      // 6. Create table from CSV data (escape table name)
      const tableName = `"${dataSource.name.replace(/"/g, '""')}"`;
      const createTableSQL = `
        CREATE TABLE ${tableName} (
          ${headers.map((h: string) => `"${h.replace(/"/g, '""')}" TEXT`).join(', ')}
        );
      `;
      console.log(`[CSV SQL] Creating table: ${createTableSQL.substring(0, 200)}...`);
      db.run(createTableSQL);
      console.log(`[CSV SQL] Table created successfully`);

      // 7. Insert CSV data
      const placeholders = headers.map(() => '?').join(', ');
      const insertSQL = `INSERT INTO ${tableName} VALUES (${placeholders})`;
      console.log(`[CSV SQL] Preparing to insert ${sampleData.length} rows`);
      const stmt = db.prepare(insertSQL);
      
      for (const row of sampleData) {
        const values = headers.map((h: string) => {
          const val = row[h];
          // Convert to string, handle null/undefined
          if (val === null || val === undefined) return null;
          return String(val);
        });
        stmt.run(values);
      }
      stmt.free();
      console.log(`[CSV SQL] Inserted ${sampleData.length} rows successfully`);

      // 8. Execute generated SQL (replace table name in SQL with quoted version)
      // The SQL might have unquoted or differently quoted table name
      let finalSQL = sqlQuery;
      // Replace table name in various SQL contexts (FROM, JOIN, etc.)
      // Handle both quoted and unquoted versions
      const escapedTableName = dataSource.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const patterns = [
        new RegExp(`\\b${escapedTableName}\\b`, 'gi'), // Unquoted
        new RegExp(`"${escapedTableName}"`, 'gi'), // Double quoted
        new RegExp(`'${escapedTableName}'`, 'gi'), // Single quoted
        new RegExp(`\`${escapedTableName}\``, 'gi'), // Backtick quoted
      ];
      
      patterns.forEach(pattern => {
        finalSQL = finalSQL.replace(pattern, tableName);
      });
      
      console.log(`[CSV SQL] Executing SQL: ${finalSQL}`);
      let result: any;
      try {
        result = db.exec(finalSQL);
        console.log(`[CSV SQL] SQL executed successfully, result sets: ${result.length}`);
      } catch (execError) {
        console.error(`[CSV SQL] SQL execution failed:`, execError);
        throw new Error(`SQL execution failed: ${execError instanceof Error ? execError.message : String(execError)}`);
      }
      
      // 9. Convert SQL.js result to array of objects
      let data: any[] = [];
      if (result.length > 0) {
        const columns = result[0].columns;
        const rows = result[0].values;
        console.log(`[CSV SQL] Converting result: ${columns.length} columns, ${rows.length} rows`);
        data = rows.map((row: any[]) => {
          const obj: any = {};
          columns.forEach((col: string, idx: number) => {
            obj[col] = row[idx];
          });
          return obj;
        });
        console.log(`[CSV SQL] Converted ${data.length} rows to objects`);
      } else {
        console.log(`[CSV SQL] No results returned from SQL query`);
      }

      // 10. Clean up
      db.close();

      // 11. Generate summary if needed
      let summary = "";
      if (outputType === "natural_language") {
        summary = await generateNaturalLanguageSummary(query, sqlQuery, data);
      } else {
        summary = `Query executed successfully. Returned ${data.length} row${data.length !== 1 ? 's' : ''}.`;
      }

      return {
        success: true,
        data,
        sql: sqlQuery,
        summary,
        outputType,
      };
    } catch (error) {
      console.error("[CSV SQL] SQL execution error:", error);
      // Fallback to simple pattern matching for basic queries
      console.log("[CSV SQL] Falling back to pattern matching");
      
      // Simple fallback: return all data with limit
      return {
        success: true,
        data: sampleData.slice(0, 100),
        summary: `Returned ${Math.min(100, sampleData.length)} rows from your dataset. Total rows: ${sampleData.length}. Note: SQL query failed, showing sample data.`,
        outputType,
      };
    }
  } catch (error) {
    console.error("CSV query error:", error);
    return {
      success: false,
      error: "Failed to query CSV data",
    };
  }
}

export async function formatForVisualization(
  data: any[],
  visualizationType: "bar_chart" | "pie_chart"
): Promise<any> {
  if (data.length === 0) {
    return { labels: [], values: [] };
  }

  // Auto-detect label and value columns
  const firstRow = data[0];
  const columns = Object.keys(firstRow);

  // Find numeric columns
  const numericColumns = columns.filter((col) => {
    return data.every((row) => !isNaN(Number(row[col])));
  });

  // Find text columns
  const textColumns = columns.filter((col) => !numericColumns.includes(col));

  const labelColumn = textColumns[0] || columns[0];
  const valueColumn = numericColumns[0] || columns[1] || columns[0];

  const labels = data.map((row) => String(row[labelColumn]));
  const values = data.map((row) => Number(row[valueColumn]) || 0);

  return {
    labels,
    values,
    labelColumn,
    valueColumn,
  };
}

/**
 * Execute a query against Blackbaud SKY API
 */
async function executeBlackbaudQuery(
  dataSource: any,
  query: string,
  conversationId: string | undefined,
  outputType: string
): Promise<QueryResult> {
  try {
    // Get conversation history if available
    let conversationHistory = "";
    if (conversationId) {
      const messages = await prisma.message.findMany({
        where: { conversationId },
        orderBy: { createdAt: "asc" },
        take: 10, // Last 10 messages
      });
      conversationHistory = messages
        .map((m) => `${m.role}: ${m.query || m.content}`)
        .join("\n");
    }

    // Get schema context for semantic search
    const schemaData = dataSource.schema ? JSON.parse(dataSource.schema) : {};
    const resources = schemaData.resources || [];
    const endpoints = schemaData.endpoints || [];

    // Search for relevant resources/endpoints
    const relevantResources = await searchRelevantTables(query, dataSource.id, 3);
    
    // Build schema context string
    let schemaContext = "Available Blackbaud SKY API Resources:\n\n";
    endpoints.forEach((endpoint: any) => {
      schemaContext += `Resource: ${endpoint.name}\n`;
      schemaContext += `Endpoint: ${endpoint.endpoint}\n`;
      if (endpoint.fields && endpoint.fields.length > 0) {
        schemaContext += `Fields: ${endpoint.fields.join(", ")}\n`;
      }
      schemaContext += "\n";
    });

    // Detect exploratory questions
    const queryLower = query.toLowerCase();
    const isExploratoryQuestion = 
      queryLower.includes("what questions") ||
      queryLower.includes("what can i ask") ||
      queryLower.includes("example queries");

    if (isExploratoryQuestion) {
      const exampleQueries = await generateExampleQueries(schemaContext);
      return {
        success: true,
        data: [],
        summary: `Here are ${exampleQueries.length} example questions you can ask about your Blackbaud data:\n\n${exampleQueries.join("\n")}`,
        outputType: "natural_language",
      };
    }

    // Generate API call from query
    const apiCall = await generateAPIFromQuery(query, schemaContext, conversationHistory);
    
    // Execute API call
    const rawData = await executeBlackbaudAPIQuery(dataSource.id, apiCall.endpoint, apiCall.params);
    
    // Format response as table
    const formattedData = formatBlackbaudResponseAsTable(rawData);

    // Generate natural language summary only for natural_language output type
    let summary = "";
    if (outputType === "natural_language") {
      summary = await generateNaturalLanguageSummary(query, `API: ${apiCall.endpoint}`, formattedData);
    }

    return {
      success: true,
      data: formattedData,
      sql: `API: ${apiCall.endpoint}`, // Store API endpoint instead of SQL
      summary,
      outputType,
    };
  } catch (error) {
    console.error("Blackbaud query execution error:", error);
    return {
      success: false,
      error: `Query execution failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

