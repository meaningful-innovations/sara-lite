/**
 * SQL Validation and Sanitization Utilities
 */

/**
 * Validate that SQL is safe to execute (SELECT only, no dangerous operations)
 */
export function validateSQL(sql: string): { valid: boolean; error?: string } {
  const normalized = sql.trim().toUpperCase();
  
  // Must start with SELECT
  if (!normalized.startsWith('SELECT')) {
    return { valid: false, error: 'Only SELECT queries are allowed' };
  }
  
  // Block dangerous keywords - but only if they appear as SQL commands (not in string literals or identifiers)
  const dangerousKeywords = [
    'DROP', 'DELETE', 'TRUNCATE', 'ALTER', 'CREATE', 'INSERT', 'UPDATE',
    'EXEC', 'EXECUTE', 'EXECUTE IMMEDIATE', 'CALL', 'GRANT', 'REVOKE',
    'MERGE', 'COPY', 'IMPORT', 'EXPORT', 'LOAD', 'BACKUP', 'RESTORE',
  ];
  
  // Remove string literals and quoted identifiers to avoid false positives
  // This regex matches single-quoted strings, double-quoted strings, and bracketed identifiers
  const sqlWithoutStrings = sql
    .replace(/'[^']*'/g, "''") // Replace single-quoted strings with empty string placeholder
    .replace(/"[^"]*"/g, '""') // Replace double-quoted strings with empty string placeholder
    .replace(/\[[^\]]*\]/g, '[]') // Replace bracketed identifiers with empty bracket placeholder
    .replace(/`[^`]*`/g, '``'); // Replace backtick-quoted identifiers with empty backtick placeholder
  
  for (const keyword of dangerousKeywords) {
    // Check if keyword appears as a standalone SQL command (not part of a word)
    // Look for keyword at start of statement or after whitespace/punctuation
    const regex = new RegExp(`(^|\\s|;|,|\\(|\\[)${keyword}\\s`, 'i');
    if (regex.test(sqlWithoutStrings)) {
      return { valid: false, error: `Dangerous keyword detected: ${keyword}` };
    }
  }
  
  // Check for multiple statements (more than one non-empty statement)
  const statements = sql.split(';').map(s => s.trim()).filter(s => s.length > 0);
  if (statements.length > 1) {
    return { valid: false, error: 'Multiple statements not allowed' };
  }
  
  // Block comments that might hide malicious code
  if (sql.includes('--') || sql.includes('/*')) {
    // Allow comments but log them
    console.warn('[SQL Validator] SQL contains comments:', sql);
  }
  
  return { valid: true };
}

/**
 * Sanitize SQL by removing potentially dangerous patterns
 */
export function sanitizeSQL(sql: string): string {
  let sanitized = sql.trim();
  
  // Extract only the first SQL statement (in case LLM generated multiple)
  const statements = sanitized.split(';').map(s => s.trim()).filter(s => s.length > 0);
  if (statements.length > 0) {
    sanitized = statements[0];
    // Add semicolon if the original had one (for proper SQL syntax)
    if (sql.trim().endsWith(';')) {
      sanitized += ';';
    }
  }
  
  // Normalize whitespace
  sanitized = sanitized.replace(/\s+/g, ' ').trim();
  
  return sanitized;
}

/**
 * Extract table names from SQL (for logging/auditing)
 */
export function extractTableNames(sql: string): string[] {
  const tableRegex = /FROM\s+([`"\[\w]+)|JOIN\s+([`"\[\w]+)/gi;
  const matches = sql.matchAll(tableRegex);
  const tables = new Set<string>();
  
  for (const match of matches) {
    const tableName = (match[1] || match[2] || '').replace(/[`"\[\]]/g, '');
    if (tableName) {
      tables.add(tableName);
    }
  }
  
  return Array.from(tables);
}

/**
 * Check if SQL appears to be a read-only query
 */
export function isReadOnlyQuery(sql: string): boolean {
  const normalized = sql.trim().toUpperCase();
  return normalized.startsWith('SELECT') || 
         normalized.startsWith('WITH') ||
         normalized.startsWith('SHOW') ||
         normalized.startsWith('DESCRIBE') ||
         normalized.startsWith('EXPLAIN');
}


