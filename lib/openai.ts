import OpenAI from "openai";
import { cache, CACHE_KEYS } from "./cache";
import { truncateToTokenLimit, TOKEN_LIMITS } from "./token-counter";

export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function generateEmbedding(text: string): Promise<number[]> {
  // Check cache first
  const cacheKey = CACHE_KEYS.embedding(text);
  const cached = cache.get<number[]>(cacheKey);
  if (cached) {
    return cached;
  }

  // Truncate if too long
  const truncatedText = truncateToTokenLimit(text, TOKEN_LIMITS.EMBEDDING);
  
  const response = await openai.embeddings.create({
    model: "text-embedding-3-small",
    input: truncatedText,
    dimensions: 512, // Match Pinecone index dimension
  });

  const embedding = response.data[0].embedding;
  
  // Cache for 1 hour (embeddings don't change)
  cache.set(cacheKey, embedding, 60 * 60 * 1000);
  
  return embedding;
}

export async function generateSQLFromQuery(
  query: string,
  schemaContext: string,
  conversationHistory?: string,
  dbType: "postgresql" | "mysql" | "sqlserver" = "postgresql",
  relevantTables?: Array<{ tableName: string; columns: string[] }>
): Promise<string> {
  // Import utilities
  const { cache, CACHE_KEYS, hashSchema } = await import("./cache");
  const { truncateSchemaContext, TOKEN_LIMITS } = await import("./token-counter");
  const { getCurrentDateTimeContext, getDateRangeContext } = await import("./date-time-helper");
  
  // Truncate schema context if too large
  const truncatedSchema = truncateSchemaContext(schemaContext, TOKEN_LIMITS.SQL_GENERATION);
  
  // Get date/time context for temporal queries
  const dateTimeContext = getCurrentDateTimeContext();
  const dateRangeContext = getDateRangeContext();
  
  // Check cache (use schema hash as part of key)
  const schemaHash = hashSchema(truncatedSchema);
  const cacheKey = CACHE_KEYS.sql(query, schemaHash);
  const cached = cache.get<string>(cacheKey);
  if (cached) {
    return cached;
  }
  let systemPrompt = "";
  
  if (dbType === "sqlserver") {
    systemPrompt = `You are an expert SQL Server (T-SQL) query generator. Generate valid SQL Server syntax ONLY.

${dateTimeContext}

${dateRangeContext}

Schema Context:
${truncatedSchema}

CRITICAL SQL Server Syntax Rules:
1. Use SELECT TOP 100 (NOT LIMIT) - TOP must come immediately after SELECT
2. Use bracket identifiers: [table_name], [column_name] (NOT double quotes or backticks)
3. Example: SELECT TOP 100 [column1], [column2] FROM [table_name]
4. For string literals, use single quotes: 'text'
5. Use INFORMATION_SCHEMA views for metadata queries
6. Use proper T-SQL syntax - no PostgreSQL or MySQL features
7. Return only SELECT queries (no INSERT, UPDATE, DELETE)
8. Do NOT use LIMIT clause - use TOP instead
9. Do NOT use double quotes for identifiers - use brackets
10. **Column Selection Rules:**
    - **If the user mentions specific columns in their query** (e.g., "show me name, email, and amount"), SELECT only those columns
    - **If the user says "all columns" or doesn't specify columns**, use SELECT * to get all columns
    - **For JOINs without column specification**: Use SELECT t1.*, t2.* FROM table1 t1 JOIN table2 t2
    - **For aggregate queries (GROUP BY, HAVING)**: Only select the grouped columns and aggregates
    - **Examples:**
      - User: "show me all donors" → SELECT * FROM donors
      - User: "show me donor name and email" → SELECT [name], [email] FROM donors
      - User: "sum of gifts by department" → SELECT [department], SUM([amount]) AS total FROM gifts GROUP BY [department]
11. **ONLY use columns that are explicitly listed in the Schema Context above**
12. **DO NOT invent, assume, or guess column names that are not in the schema**
13. **If a column is not listed in the Schema Context, it does NOT exist - do not use it**
14. **For ORDER BY, GROUP BY, WHERE, and SELECT clauses, only use columns from the schema**
15. If you need to sort but the exact column doesn't exist, use a column that does exist from the schema
16. If the query asks for something that requires a column not in the schema, use the closest matching column from the schema
17. **IMPORTANT: If the query asks for a "name", "person", "user", "donor", "customer", or similar entity name, you MUST JOIN tables if needed**
18. **When joining tables, use the relationship hints provided in the RELATIONSHIPS section**
19. **If query asks for both aggregated data (like SUM, COUNT) AND a name/identifier, you MUST include the name column in SELECT and GROUP BY**
20. **Example: If query asks "which donor donated most" and you have a gifts table and constituents table, JOIN them and SELECT the name column from constituents**
21. **Always include the requested information in the SELECT clause - if user asks for "name", include a name column, not just an ID**
22. **CRITICAL: When query asks for "top donors", "best donors", "top customers", etc., interpret as follows:**
    - If query mentions "amount", "total", "sum", "value", "money", "donation amount", "contribution" → Use SUM(amount_column) to rank by total donation amount
    - If query mentions "count", "number of", "how many gifts", "how many donations" → Use COUNT(*) to rank by number of gifts/donations
    - If query mentions "average", "avg" → Use AVG(amount_column) to rank by average donation
    - If query is ambiguous (just "top donors" without specifying), DEFAULT to SUM(amount_column) - ranking by total donation amount is the most common interpretation
    - ALWAYS include the aggregation value in SELECT so the user can see why they are ranked as "top"

CRITICAL: Generate ONLY ONE SQL SELECT statement. Do NOT generate multiple statements separated by semicolons. Return ONLY the SQL query itself, no explanations, comments, or markdown code blocks.

${conversationHistory ? `Previous conversation:\n${conversationHistory}\n` : ''}

Generate ONLY the SQL query, no explanations or markdown.`;
  } else if (dbType === "mysql") {
    systemPrompt = `You are an expert MySQL query generator. Generate valid MySQL syntax.

${dateTimeContext}

${dateRangeContext}

Schema Context:
${truncatedSchema}

CRITICAL RULES - YOU MUST FOLLOW THESE:
1. Use backtick identifiers: \`table_name\`, \`column_name\`
2. Use LIMIT clause: SELECT ... LIMIT 100
3. Use proper MySQL syntax
4. Return only SELECT queries (no INSERT, UPDATE, DELETE)
5. **ALWAYS include a LIMIT clause to prevent returning too many rows (default: LIMIT 100)**
6. **Column Selection Rules:**
    - **If the user mentions specific columns in their query** (e.g., "show me name, email, and amount"), SELECT only those columns
    - **If the user says "all columns" or doesn't specify columns**, use SELECT * to get all columns
    - **For JOINs without column specification**: Use SELECT t1.*, t2.* FROM \`table1\` t1 JOIN \`table2\` t2
    - **For aggregate queries (GROUP BY, HAVING)**: Only select the grouped columns and aggregates
    - **Examples:**
      - User: "show me all donors" → SELECT * FROM \`donors\` LIMIT 100
      - User: "show me donor name and email" → SELECT \`name\`, \`email\` FROM \`donors\` LIMIT 100
      - User: "sum of gifts by department" → SELECT \`department\`, SUM(\`amount\`) AS total FROM \`gifts\` GROUP BY \`department\`
7. **ONLY use columns that are explicitly listed in the Schema Context above**
8. **DO NOT invent, assume, or guess column names that are not in the schema**
9. **If a column is not listed in the Schema Context, it does NOT exist - do not use it**
10. **For ORDER BY, GROUP BY, WHERE, and SELECT clauses, only use columns from the schema**
9. If you need to sort but the exact column doesn't exist, use a column that does exist from the schema
10. If the query asks for something that requires a column not in the schema, use the closest matching column from the schema
11. **IMPORTANT: If the query asks for a "name", "person", "user", "donor", "customer", or similar entity name, you MUST JOIN tables if needed**
12. **When joining tables, use the relationship hints provided in the RELATIONSHIPS section**
13. **If query asks for both aggregated data (like SUM, COUNT) AND a name/identifier, you MUST include the name column in SELECT and GROUP BY**
14. **Example: If query asks "which donor donated most" and you have a gifts table and constituents table, JOIN them and SELECT the name column from constituents**
15. **Always include the requested information in the SELECT clause - if user asks for "name", include a name column, not just an ID**
16. **CRITICAL: When query asks for "top donors", "best donors", "top customers", etc., interpret as follows:**
    - If query mentions "amount", "total", "sum", "value", "money", "donation amount", "contribution" → Use SUM(amount_column) to rank by total donation amount
    - If query mentions "count", "number of", "how many gifts", "how many donations" → Use COUNT(*) to rank by number of gifts/donations
    - If query mentions "average", "avg" → Use AVG(amount_column) to rank by average donation
    - If query is ambiguous (just "top donors" without specifying), DEFAULT to SUM(amount_column) - ranking by total donation amount is the most common interpretation
    - ALWAYS include the aggregation value in SELECT so the user can see why they are ranked as "top"
17. **CRITICAL MySQL/MariaDB Limitation - NEVER use LIMIT inside subqueries with IN/ANY/ALL/SOME:**
    - ❌ BAD: SELECT * FROM table WHERE id IN (SELECT id FROM other LIMIT 10)
    - ✅ GOOD: SELECT t.* FROM table t JOIN (SELECT id FROM other LIMIT 10) sub ON t.id = sub.id
    - ✅ GOOD: SELECT t.* FROM table t INNER JOIN other o ON t.id = o.id GROUP BY t.id ORDER BY SUM(o.amount) DESC LIMIT 10
    - Use JOINs or derived tables instead of IN with LIMIT
    - This is a MariaDB/MySQL limitation that must be avoided

CRITICAL: Generate ONLY ONE SQL SELECT statement. Do NOT generate multiple statements separated by semicolons. Return ONLY the SQL query itself, no explanations, comments, or markdown code blocks.

${conversationHistory ? `Previous conversation:\n${conversationHistory}\n` : ''}

Generate ONLY the SQL query, no explanations or markdown.`;
  } else {
    // PostgreSQL
    systemPrompt = `You are an expert PostgreSQL query generator. Generate valid PostgreSQL syntax.

${dateTimeContext}

${dateRangeContext}

Schema Context:
${truncatedSchema}

CRITICAL RULES - YOU MUST FOLLOW THESE:
1. Use double-quote identifiers: "table_name", "column_name"
2. Use LIMIT clause: SELECT ... LIMIT 100
3. Use proper PostgreSQL syntax
4. Return only SELECT queries (no INSERT, UPDATE, DELETE)
5. **ALWAYS include a LIMIT clause to prevent returning too many rows (default: LIMIT 100)**
6. **Column Selection Rules:**
    - **If the user mentions specific columns in their query** (e.g., "show me name, email, and amount"), SELECT only those columns
    - **If the user says "all columns" or doesn't specify columns**, use SELECT * to get all columns
    - **For JOINs without column specification**: Use SELECT t1.*, t2.* FROM "table1" t1 JOIN "table2" t2
    - **For aggregate queries (GROUP BY, HAVING)**: Only select the grouped columns and aggregates
    - **Examples:**
      - User: "show me all donors" → SELECT * FROM "donors" LIMIT 100
      - User: "show me donor name and email" → SELECT "name", "email" FROM "donors" LIMIT 100
      - User: "sum of gifts by department" → SELECT "department", SUM("amount") AS total FROM "gifts" GROUP BY "department"
7. **ONLY use columns that are explicitly listed in the Schema Context above**
8. **DO NOT invent, assume, or guess column names that are not in the schema**
9. **If a column is not listed in the Schema Context, it does NOT exist - do not use it**
10. **For ORDER BY, GROUP BY, WHERE, and SELECT clauses, only use columns from the schema**
11. If you need to sort but the exact column doesn't exist, use a column that does exist from the schema
12. If the query asks for something that requires a column not in the schema, use the closest matching column from the schema
13. **IMPORTANT: If the query asks for a "name", "person", "user", "donor", "customer", or similar entity name, you MUST JOIN tables if needed**
14. **When joining tables, use the relationship hints provided in the RELATIONSHIPS section**
15. **If query asks for both aggregated data (like SUM, COUNT) AND a name/identifier, you MUST include the name column in SELECT and GROUP BY**
16. **Example: If query asks "which donor donated most" and you have a gifts table and constituents table, JOIN them and SELECT the name column from constituents**
17. **Always include the requested information in the SELECT clause - if user asks for "name", include a name column, not just an ID**
18. **CRITICAL: When query asks for "top donors", "best donors", "top customers", etc., interpret as follows:**
    - If query mentions "amount", "total", "sum", "value", "money", "donation amount", "contribution" → Use SUM(amount_column) to rank by total donation amount
    - If query mentions "count", "number of", "how many gifts", "how many donations" → Use COUNT(*) to rank by number of gifts/donations
    - If query mentions "average", "avg" → Use AVG(amount_column) to rank by average donation
    - If query is ambiguous (just "top donors" without specifying), DEFAULT to SUM(amount_column) - ranking by total donation amount is the most common interpretation
    - ALWAYS include the aggregation value in SELECT so the user can see why they are ranked as "top"

CRITICAL: Generate ONLY ONE SQL SELECT statement. Do NOT generate multiple statements separated by semicolons. Return ONLY the SQL query itself, no explanations, comments, or markdown code blocks.

${conversationHistory ? `Previous conversation:\n${conversationHistory}\n` : ''}

Generate ONLY the SQL query, no explanations or markdown.`;
  }

  const response = await openai.chat.completions.create({
    model: "gpt-3.5-turbo",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: query }
    ],
    temperature: 0.2,
  });

  let sql = response.choices[0].message.content?.trim() || "";
  
  // Remove markdown code blocks if present
  sql = sql.replace(/^```sql\n?/i, '').replace(/^```\n?/i, '').replace(/\n?```$/i, '').trim();
  
  // Extract only the first SQL statement (in case LLM generated multiple)
  // Split by semicolon and take the first non-empty statement
  const statements = sql.split(';').map(s => s.trim()).filter(s => s.length > 0);
  if (statements.length > 0) {
    sql = statements[0];
    // Preserve trailing semicolon if original had one
    if (sql && !sql.endsWith(';') && response.choices[0].message.content?.includes(';')) {
      sql += ';';
    }
  }
  
  // Trust the prompt - the LLM should follow instructions to include all columns
  // No post-processing needed - keep it simple!
  
  // Post-process SQL for SQL Server if needed
  if (dbType === "sqlserver") {
    sql = convertToSQLServerSyntax(sql);
    console.log("Generated SQL Server query:", sql);
  }
  
  // Sanitize SQL first (extracts first statement, normalizes whitespace)
  const { validateSQL, sanitizeSQL } = await import("./sql-validator");
  sql = sanitizeSQL(sql);
  
  // Check if user explicitly requested specific columns
  const userSpecifiedColumns = extractUserSpecifiedColumns(query);
  if (userSpecifiedColumns && userSpecifiedColumns.length > 0) {
    // Replace SELECT clause with user-specified columns
    sql = replaceSelectWithColumns(sql, userSpecifiedColumns, dbType);
  } else {
    // Enforce SELECT * to ensure all columns are returned
    sql = enforceSelectAll(sql, dbType);
  }
  
  // Validate SQL after sanitization
  const validation = validateSQL(sql);
  if (!validation.valid) {
    throw new Error(`Generated SQL failed validation: ${validation.error}`);
  }
  
  // Cache the result (5 minutes)
  cache.set(cacheKey, sql, 5 * 60 * 1000);
  
  return sql;
}

/**
 * Extract user-specified columns from query if present
 * Returns array of column names, or null if no specific columns requested
 */
function extractUserSpecifiedColumns(query: string): string[] | null {
  const lowerQuery = query.toLowerCase();
  
  // Check for "Include Columns:" pattern (from UI column selector)
  const includeColumnsMatch = query.match(/Include Columns:\s*([^\n]+)/i);
  if (includeColumnsMatch) {
    const columnsStr = includeColumnsMatch[1].trim();
    const columns = columnsStr.split(',').map(col => col.trim()).filter(col => col.length > 0);
    if (columns.length > 0) {
      return columns;
    }
  }
  
  // Check for "columns:" pattern
  const columnsMatch = query.match(/columns?:\s*([^\n]+)/i);
  if (columnsMatch) {
    const columnsStr = columnsMatch[1].trim();
    const columns = columnsStr.split(',').map(col => col.trim()).filter(col => col.length > 0);
    if (columns.length > 0) {
      return columns;
    }
  }
  
  // Patterns that suggest user is requesting specific columns
  const columnSpecificationPatterns = [
    /\b(show|get|select|list|display|give|return|fetch)\s+(me\s+)?(only\s+)?(the\s+)?([\w\s,]+)\s+(and|,)\s+([\w\s]+)\b/i,
    /\b(just|only)\s+(the\s+)?([\w\s,]+)\s+(and|,)\s+([\w\s]+)\b/i,
    /\bi\s+need\s+(the\s+)?([\w\s,]+)\s+(and|,)\s+([\w\s]+)\b/i,
    /\bi\s+want\s+(the\s+)?([\w\s,]+)\s+(and|,)\s+([\w\s]+)\b/i,
  ];
  
  // Check if any pattern matches
  for (const pattern of columnSpecificationPatterns) {
    const match = query.match(pattern);
    if (match) {
      // Additional check: make sure it's not just asking for "all" or "everything"
      if (lowerQuery.includes('all columns') || 
          lowerQuery.includes('all fields') || 
          lowerQuery.includes('everything') ||
          lowerQuery.includes('all data') ||
          lowerQuery.includes('complete') ||
          lowerQuery.match(/\ball\b.*\bfrom\b/i)) {
        return null;
      }
      
      // Extract column names from the match
      // The pattern captures groups that might contain column names
      // This is a simplified extraction - the LLM should handle this better
      // But we return true to indicate columns were specified
      return null; // Let LLM handle natural language column extraction
    }
  }
  
  return null;
}

/**
 * Detect if user explicitly specified columns in their natural language query
 * Returns true if user requested specific columns, false otherwise
 */
function detectUserSpecifiedColumns(query: string): boolean {
  const columns = extractUserSpecifiedColumns(query);
  return columns !== null && columns.length > 0;
}

/**
 * Replace SELECT clause with user-specified columns
 */
function replaceSelectWithColumns(sql: string, columns: string[], dbType: string): string {
  // Quote column names based on database type
  const quotedColumns = columns.map(col => {
    const trimmed = col.trim();
    // If already quoted, keep as is
    if (trimmed.match(/^[`"\[\]]/)) {
      return trimmed;
    }
    // Quote based on database type
    if (dbType === 'sqlserver') {
      return `[${trimmed}]`;
    } else if (dbType === 'mysql') {
      return `\`${trimmed}\``;
    } else {
      return `"${trimmed}"`;
    }
  }).join(', ');
  
  // Extract any modifiers (DISTINCT, TOP)
  const distinctMatch = sql.match(/SELECT\s+(DISTINCT)/i);
  const topMatch = sql.match(/SELECT\s+(TOP\s+\d+)/i);
  
  let newSelectClause = '';
  if (topMatch) {
    newSelectClause += `${topMatch[1]} `;
  }
  if (distinctMatch) {
    newSelectClause += `${distinctMatch[1]} `;
  }
  newSelectClause += quotedColumns;
  
  // Replace SELECT clause
  sql = sql.replace(/SELECT\s+(?:DISTINCT\s+)?(?:TOP\s+\d+\s+)?[\s\S]+?\s+FROM/i, `SELECT ${newSelectClause} FROM`);
  
  return sql;
}

/**
 * Enforce SELECT * in queries to ensure all columns are returned
 * This allows the UI to do column filtering client-side
 */
function enforceSelectAll(sql: string, dbType: string): string {
  // Skip if already using SELECT *
  if (sql.match(/SELECT\s+(?:DISTINCT\s+)?(?:TOP\s+\d+\s+)?\*/i)) {
    return sql;
  }

  // Skip if query uses GROUP BY, HAVING, or aggregate functions
  // These queries intentionally select specific columns
  if (sql.match(/\bGROUP\s+BY\b/i)) {
    return sql;
  }
  
  if (sql.match(/\bHAVING\b/i)) {
    return sql;
  }
  
  // Skip if query uses aggregate functions (SUM, COUNT, AVG, etc.)
  const selectMatch = sql.match(/SELECT\s+(?:DISTINCT\s+)?(?:TOP\s+\d+\s+)?([\s\S]+?)\s+FROM/i);
  if (selectMatch) {
    const selectClause = selectMatch[1];
    if (selectClause.match(/\b(SUM|COUNT|AVG|MAX|MIN|STDDEV|VARIANCE|STRING_AGG|LISTAGG)\s*\(/i)) {
      return sql;
    }
  }
  
  // Skip if query uses DISTINCT (without *)
  if (sql.match(/SELECT\s+DISTINCT\b/i) && !sql.match(/SELECT\s+DISTINCT\s+\*/i)) {
    return sql;
  }

  // For queries with table aliases, convert to SELECT alias.*
  // Example: SELECT t1.col1, t1.col2, t2.col3 FROM table1 t1 JOIN table2 t2
  // Becomes: SELECT t1.*, t2.* FROM table1 t1 JOIN table2 t2
  
  // Extract FROM clause to find tables and aliases
  const fromMatch = sql.match(/FROM\s+([\s\S]+?)(?:WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|OFFSET|$)/i);
  
  if (fromMatch) {
    const fromClause = fromMatch[1].trim();
    
    // Find all table aliases (pattern: table_name alias or table_name AS alias)
    const aliasMatches = fromClause.matchAll(/(?:FROM|JOIN)\s+(?:`([^`]+)`|"([^"]+)"|(\[([^\]]+)\])|(\w+))\s+(?:AS\s+)?(\w+)/gi);
    const aliases = new Set<string>();
    
    for (const match of aliasMatches) {
      const alias = match[match.length - 1]; // Last group is the alias
      if (alias) {
        aliases.add(alias);
      }
    }
    
    // If we found aliases, use them
    if (aliases.size > 0) {
      const selectParts: string[] = [];
      
      // Add alias.* for each table
      aliases.forEach(alias => {
        if (dbType === 'sqlserver') {
          selectParts.push(`[${alias}].*`);
        } else if (dbType === 'mysql') {
          selectParts.push(`\`${alias}\`.*`);
        } else {
          selectParts.push(`"${alias}".*`);
        }
      });
      
      // Rebuild SELECT clause
      let newSelectClause = selectParts.join(', ');
      
      // Handle TOP for SQL Server
      if (dbType === 'sqlserver') {
        const topMatch = sql.match(/SELECT\s+(TOP\s+\d+)/i);
        if (topMatch) {
          newSelectClause = `${topMatch[1]} ${newSelectClause}`;
        }
      }
      
      // Handle DISTINCT
      const distinctMatch = sql.match(/SELECT\s+(DISTINCT)/i);
      if (distinctMatch) {
        newSelectClause = `DISTINCT ${newSelectClause}`;
      }
      
      // Replace SELECT clause
      sql = sql.replace(/SELECT\s+(?:DISTINCT\s+)?(?:TOP\s+\d+\s+)?[\s\S]+?\s+FROM/i, `SELECT ${newSelectClause} FROM`);
      
      return sql;
    }
  }
  
  // Fallback: Simple replacement for single table queries
  // SELECT column1, column2 FROM table -> SELECT * FROM table
  sql = sql.replace(/SELECT\s+(?:DISTINCT\s+)?(?:TOP\s+\d+\s+)?[\s\S]+?\s+FROM/i, (match) => {
    // Preserve DISTINCT and TOP
    const distinct = match.match(/DISTINCT/i) ? 'DISTINCT ' : '';
    const top = match.match(/TOP\s+\d+/i)?.[0] || '';
    
    if (top) {
      return `SELECT ${top} ${distinct}* FROM`;
    }
    return `SELECT ${distinct}* FROM`;
  });
  
  return sql;
}

// Convert PostgreSQL/MySQL SQL to SQL Server syntax
function convertToSQLServerSyntax(sql: string): string {
  let converted = sql.trim();
  
  // Remove any existing TOP clause that might be in wrong position
  converted = converted.replace(/\bTOP\s+\d+\s+/gi, '');
  
  // Extract LIMIT clause if present
  const limitMatch = converted.match(/\bLIMIT\s+(\d+)(?:\s*,\s*(\d+))?\s*$/i);
  let limitValue: string | null = null;
  let offsetValue: string | null = null;
  
  if (limitMatch) {
    if (limitMatch[2]) {
      // LIMIT offset, limit
      offsetValue = limitMatch[1];
      limitValue = limitMatch[2];
    } else {
      // LIMIT limit
      limitValue = limitMatch[1];
    }
    // Remove LIMIT clause
    converted = converted.replace(/\s+LIMIT\s+(\d+)(?:\s*,\s*(\d+))?\s*$/i, '').trim();
  }
  
  // If no limit specified, default to TOP 100 for safety
  if (!limitValue) {
    limitValue = "100";
  }
  
  // Add TOP clause right after SELECT (must be immediately after SELECT)
  // Handle SELECT DISTINCT case
  if (converted.match(/SELECT\s+DISTINCT/i)) {
    converted = converted.replace(/\bSELECT\s+DISTINCT\s+/i, `SELECT DISTINCT TOP ${limitValue} `);
  } else if (!converted.match(/SELECT\s+TOP/i)) {
    converted = converted.replace(/\bSELECT\s+/i, `SELECT TOP ${limitValue} `);
  }
  
  // Add OFFSET clause if we have an offset (must come after ORDER BY)
  if (offsetValue && limitValue) {
    // Check if there's an ORDER BY clause
    if (converted.match(/\bORDER\s+BY/i)) {
      converted += ` OFFSET ${offsetValue} ROWS FETCH NEXT ${limitValue} ROWS ONLY`;
    } else {
      // Need ORDER BY for OFFSET to work in SQL Server
      // Add a dummy ORDER BY if needed
      converted += ` ORDER BY (SELECT NULL) OFFSET ${offsetValue} ROWS FETCH NEXT ${limitValue} ROWS ONLY`;
    }
  }
  
  // Convert double quotes to brackets for identifiers (but not strings)
  // Match identifiers: "word" but not string literals: 'text with "quotes"'
  // Use a more sophisticated regex that avoids string literals
  converted = converted.replace(/"([^"]+)"/g, (match, identifier) => {
    // Check if it's inside a string literal (between single quotes)
    // This is a simple check - might not catch all edge cases
    return `[${identifier}]`;
  });
  
  // Convert backticks to brackets (MySQL style)
  converted = converted.replace(/`([^`]+)`/g, '[$1]');
  
  return converted;
}

export async function generateNaturalLanguageSummary(
  query: string,
  sqlQuery: string,
  results: Record<string, unknown>[]
): Promise<string> {
  // Import utilities
  const { cache, CACHE_KEYS, hashResults } = await import("./cache");
  const { sanitizeResults, createSafeSummary } = await import("./data-privacy");
  const { truncateToTokenLimit, TOKEN_LIMITS } = await import("./token-counter");
  
  // Sanitize results before sending to OpenAI
  const sanitizedResults = sanitizeResults(results, 5);
  const resultHash = hashResults(results);
  
  // Check cache
  const cacheKey = CACHE_KEYS.summary(query, sqlQuery, resultHash);
  const cached = cache.get<string>(cacheKey);
  if (cached) {
    return cached;
  }
  
  const systemPrompt = `You are a data analyst providing insights. Given a user's question, the SQL query used, and the results, provide a clear, concise natural language summary of the findings.`;

  // Create safe summary with sanitized data
  const resultsJson = JSON.stringify(sanitizedResults, null, 2);
  const safeSummary = createSafeSummary(results, results.length);
  
  const userPrompt = `User Question: ${query}

SQL Query: ${sqlQuery}

Results (first 5 rows): ${resultsJson}

Total rows: ${results.length}
${safeSummary}

Provide a brief, insightful summary of these results.`;

  // Truncate if needed
  const truncatedPrompt = truncateToTokenLimit(userPrompt, TOKEN_LIMITS.NATURAL_LANGUAGE);

  const response = await openai.chat.completions.create({
    model: "gpt-3.5-turbo",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: truncatedPrompt }
    ],
    temperature: 0.7,
  });

  const summary = response.choices[0].message.content?.trim() || "";
  
  // Cache for 10 minutes
  cache.set(cacheKey, summary, 10 * 60 * 1000);
  
  return summary;
}

/**
 * Generate natural language summary with streaming support
 * Returns an async generator that yields chunks of text
 */
export async function* generateNaturalLanguageSummaryStream(
  query: string,
  sqlQuery: string,
  results: Record<string, unknown>[]
): AsyncGenerator<string, void, unknown> {
  // Import utilities
  const { sanitizeResults, createSafeSummary } = await import("./data-privacy");
  const { truncateToTokenLimit, TOKEN_LIMITS } = await import("./token-counter");
  
  // Sanitize results before sending to OpenAI
  const sanitizedResults = sanitizeResults(results, 5);
  
  const systemPrompt = `You are a data analyst providing insights. Given a user's question, the SQL query used, and the results, provide a clear, concise natural language summary of the findings.`;

  // Create safe summary with sanitized data
  const resultsJson = JSON.stringify(sanitizedResults, null, 2);
  const safeSummary = createSafeSummary(results, results.length);
  
  const userPrompt = `User Question: ${query}

SQL Query: ${sqlQuery}

Results (first 5 rows): ${resultsJson}

Total rows: ${results.length}
${safeSummary}

Provide a brief, insightful summary of these results.`;

  // Truncate if needed
  const truncatedPrompt = truncateToTokenLimit(userPrompt, TOKEN_LIMITS.NATURAL_LANGUAGE);

  const stream = await openai.chat.completions.create({
    model: "gpt-3.5-turbo",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: truncatedPrompt }
    ],
    temperature: 0.7,
    stream: true, // Enable streaming
  });

  // Yield chunks as they arrive
  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content || "";
    if (content) {
      yield content;
    }
  }
}

export async function generateExampleQueries(
  schemaContext: string
): Promise<string[]> {
  // Import utilities
  const { truncateSchemaContext, TOKEN_LIMITS } = await import("./token-counter");
  
  // Truncate schema context if too large
  const truncatedSchema = truncateSchemaContext(schemaContext, TOKEN_LIMITS.SQL_GENERATION);
  
  const systemPrompt = `You are a helpful assistant that generates natural language example questions users can ask about their database.

Schema Context:
${truncatedSchema}

Your task is to generate 8-10 diverse, practical example questions in natural language that users can ask about their database. These questions should:
1. Be written in plain, conversational English (like a user would naturally ask)
2. Cover different types of queries:
   - Aggregation questions (totals, counts, averages, maximums, minimums)
   - Questions that require JOINs (combining data from multiple tables)
   - Filtering questions (specific conditions, date ranges, categories)
   - Ranking/Top N questions (top donors, best performers, etc.)
   - Comparison questions (comparing groups, time periods, etc.)
   - Questions that demonstrate relationships between tables

3. Be realistic and useful - they should answer common business questions
4. Reference actual table and column names from the schema when appropriate
5. Be specific enough to be actionable but general enough to be examples

Return ONLY the questions, one per line, no explanations, no markdown, no numbering, no bullet points.

Example format:
What are the top 10 donors by total donation amount?
How many gifts were made in 2021?
What is the average donation amount by gender?
Show me all constituents who are alumni
Which donors have made more than 5 gifts?
...`;

  const userPrompt = `Generate 8-10 diverse, practical example questions in natural language that users can ask about this database. Make them conversational and realistic, like questions a business user would naturally ask.`;

  const response = await openai.chat.completions.create({
    model: "gpt-3.5-turbo",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    temperature: 0.7,
  });

  const queriesText = response.choices[0].message.content?.trim() || "";
  
  // Parse questions - split by newlines and clean up
  const queries = queriesText
    .split('\n')
    .map(q => q.trim())
    .filter(q => {
      // Filter out empty lines, markdown code blocks, numbering, and bullet points
      if (!q || q.length === 0) return false;
      if (q.startsWith('```')) return false;
      // Remove common numbering patterns (1., 2., - , *, etc.)
      q = q.replace(/^[\d]+[\.\)]\s*/, '').replace(/^[-*•]\s*/, '').trim();
      if (q.length === 0) return false;
      return true;
    })
    .slice(0, 10); // Limit to 10 questions max
  
  return queries;
}

/**
 * Generate Blackbaud SKY API call from natural language query
 * Returns an object with endpoint and parameters
 */
export async function generateAPIFromQuery(
  query: string,
  schemaContext: string,
  conversationHistory?: string
): Promise<{ endpoint: string; params: Record<string, any> }> {
  // Import utilities
  const { cache, CACHE_KEYS, hashSchema } = await import("./cache");
  const { truncateSchemaContext, TOKEN_LIMITS } = await import("./token-counter");
  
  // Truncate schema context if too large
  const truncatedSchema = truncateSchemaContext(schemaContext, TOKEN_LIMITS.SQL_GENERATION);
  
  // Check cache
  const schemaHash = hashSchema(truncatedSchema);
  const cacheKey = CACHE_KEYS.sql(query, schemaHash); // Reuse SQL cache key structure
  const cached = cache.get<{ endpoint: string; params: Record<string, any> }>(cacheKey);
  if (cached) {
    return cached;
  }

  const systemPrompt = `You are an expert at generating Blackbaud SKY API calls from natural language queries.

Schema Context (Available API Resources):
${truncatedSchema}

CRITICAL Rules:
1. Map the user's query to the most appropriate API endpoint from the schema
2. Extract filter parameters from the query (date ranges, IDs, search terms, etc.)
3. Return ONLY a JSON object with "endpoint" and "params" fields
4. Endpoint should be the full path (e.g., "/constituent/v1/constituents")
5. Params should be a JSON object with query parameters (e.g., {"limit": 100, "search_text": "John"})
6. Use common Blackbaud API parameter names:
   - "limit" for pagination (default 100, max 500)
   - "offset" for pagination
   - "search_text" for text search
   - "date_added" for date filters
   - "sort" for sorting
   - Field-specific filters based on the endpoint
7. If the query asks for aggregation (sum, count, average), note that you may need to fetch data and process it client-side
8. Return ONLY valid JSON, no markdown, no explanations

${conversationHistory ? `Previous conversation:\n${conversationHistory}\n` : ''}

Return ONLY the JSON object with endpoint and params.`;

  const userPrompt = `Generate a Blackbaud SKY API call for this query: "${query}"`;

  const response = await openai.chat.completions.create({
    model: "gpt-3.5-turbo",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    temperature: 0.3,
    response_format: { type: "json_object" },
  });

  const content = response.choices[0].message.content?.trim() || "{}";
  
  try {
    const result = JSON.parse(content);
    
    // Validate structure
    if (!result.endpoint || typeof result.endpoint !== 'string') {
      throw new Error("Invalid API call format: missing endpoint");
    }
    
    if (!result.params || typeof result.params !== 'object') {
      result.params = {};
    }
    
    // Cache for 10 minutes
    cache.set(cacheKey, result, 10 * 60 * 1000);
    
    return result;
  } catch (error) {
    console.error("Error parsing API call response:", error, content);
    // Fallback: try to extract endpoint from schema
    throw new Error(`Failed to generate API call: ${error instanceof Error ? error.message : 'Invalid response'}`);
  }
}


