/**
 * Token Counting Utilities
 * Estimates token count for text to avoid exceeding model limits
 */

// Rough estimation: 1 token ≈ 4 characters for English text
// This is a conservative estimate (actual is ~3-4 chars per token)
const CHARS_PER_TOKEN = 4;

/**
 * Estimate token count for a string
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/**
 * Truncate text to fit within token limit
 */
export function truncateToTokenLimit(text: string, maxTokens: number): string {
  const maxChars = maxTokens * CHARS_PER_TOKEN;
  if (text.length <= maxChars) return text;
  
  // Truncate and add indicator
  return text.slice(0, maxChars - 20) + '\n\n[Content truncated due to token limit]';
}

/**
 * Truncate schema context intelligently
 * Prioritizes: table names, column names, then sample values
 */
export function truncateSchemaContext(
  schemaContext: string,
  maxTokens: number
): string {
  const currentTokens = estimateTokens(schemaContext);
  if (currentTokens <= maxTokens) return schemaContext;
  
  // If we need to truncate significantly, prioritize structure over samples
  const lines = schemaContext.split('\n');
  const essentialLines: string[] = [];
  const sampleLines: string[] = [];
  
  for (const line of lines) {
    if (line.includes('Sample Values:') || line.includes('example values:')) {
      sampleLines.push(line);
    } else {
      essentialLines.push(line);
    }
  }
  
  // Build truncated version: all essential, then samples until limit
  let truncated = essentialLines.join('\n');
  const remainingTokens = maxTokens - estimateTokens(truncated);
  
  if (remainingTokens > 100) {
    // Add samples if we have room
    for (const sampleLine of sampleLines) {
      const lineTokens = estimateTokens(sampleLine);
      if (estimateTokens(truncated + '\n' + sampleLine) <= maxTokens) {
        truncated += '\n' + sampleLine;
      } else {
        break;
      }
    }
  }
  
  return truncateToTokenLimit(truncated, maxTokens);
}

/**
 * Get safe token limits for different operations
 */
export const TOKEN_LIMITS = {
  // GPT-3.5-turbo context window: 16,385 tokens
  // Reserve space for system prompt, user query, and response
  SQL_GENERATION: 12000,  // Schema context + conversation history
  NATURAL_LANGUAGE: 8000, // Query + SQL + results summary
  EMBEDDING: 8000,        // Text for embedding (usually shorter)
};





