/**
 * Data Privacy Utilities
 * Masks/sanitizes sensitive data before sending to external APIs
 */

// Common patterns for sensitive data
const SENSITIVE_PATTERNS = {
  ssn: /^\d{3}-?\d{2}-?\d{4}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  phone: /^[\d\s\-\(\)\+]{10,}$/,
  creditCard: /^\d{4}[\s\-]?\d{4}[\s\-]?\d{4}[\s\-]?\d{4}$/,
  ipAddress: /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
};

// Column names that likely contain sensitive data
const SENSITIVE_COLUMN_NAMES = [
  'ssn', 'social', 'password', 'passwd', 'pwd', 'secret', 'token', 'api_key',
  'credit_card', 'card_number', 'cvv', 'cvc', 'pin', 'account_number',
  'bank_account', 'routing', 'email', 'phone', 'mobile', 'telephone',
  'address', 'street', 'city', 'zip', 'postal', 'dob', 'birth_date',
  'salary', 'income', 'wage', 'salary_amount', 'compensation',
  'medical', 'health', 'diagnosis', 'prescription', 'patient_id',
];

/**
 * Check if a column name suggests sensitive data
 */
export function isSensitiveColumn(columnName: string): boolean {
  const lower = columnName.toLowerCase();
  return SENSITIVE_COLUMN_NAMES.some(pattern => lower.includes(pattern));
}

/**
 * Check if a value matches sensitive data patterns
 */
export function isSensitiveValue(value: any): boolean {
  if (typeof value !== 'string') return false;
  
  const trimmed = value.trim();
  return Object.values(SENSITIVE_PATTERNS).some(pattern => pattern.test(trimmed));
}

/**
 * Mask a sensitive value
 */
export function maskValue(value: any, maskChar: string = '*'): string {
  if (value === null || value === undefined) return '[null]';
  
  const str = String(value);
  if (str.length <= 2) return maskChar.repeat(str.length);
  if (str.length <= 4) return str[0] + maskChar.repeat(str.length - 1);
  
  // Show first 2 and last 2 characters, mask the middle
  const visibleStart = str.slice(0, 2);
  const visibleEnd = str.slice(-2);
  const maskedMiddle = maskChar.repeat(Math.max(4, str.length - 4));
  
  return `${visibleStart}${maskedMiddle}${visibleEnd}`;
}

/**
 * Sanitize a data row by masking sensitive columns
 */
export function sanitizeRow(row: Record<string, any>): Record<string, any> {
  const sanitized: Record<string, any> = {};
  
  for (const [key, value] of Object.entries(row)) {
    if (isSensitiveColumn(key) || isSensitiveValue(value)) {
      sanitized[key] = maskValue(value);
    } else {
      sanitized[key] = value;
    }
  }
  
  return sanitized;
}

/**
 * Sanitize query results before sending to external APIs
 */
export function sanitizeResults(results: any[], maxRows: number = 5): any[] {
  return results.slice(0, maxRows).map(row => sanitizeRow(row));
}

/**
 * Create a summary of results without exposing sensitive data
 */
export function createSafeSummary(results: any[], rowCount: number): string {
  if (results.length === 0) {
    return `Query returned ${rowCount} rows with no data.`;
  }
  
  const columnNames = Object.keys(results[0]);
  const sensitiveColumns = columnNames.filter(col => isSensitiveColumn(col));
  
  let summary = `Query returned ${rowCount} row${rowCount !== 1 ? 's' : ''} with ${columnNames.length} column${columnNames.length !== 1 ? 's' : ''}.`;
  
  if (sensitiveColumns.length > 0) {
    summary += ` Note: ${sensitiveColumns.length} sensitive column${sensitiveColumns.length !== 1 ? 's' : ''} detected and masked.`;
  }
  
  return summary;
}





