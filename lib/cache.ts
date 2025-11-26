/**
 * Simple in-memory cache for API responses
 * In production, consider using Redis or similar
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class SimpleCache {
  private cache: Map<string, CacheEntry<any>> = new Map();
  private readonly DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes

  /**
   * Get value from cache
   */
  get<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    
    return entry.value as T;
  }

  /**
   * Set value in cache
   */
  set<T>(key: string, value: T, ttlMs?: number): void {
    const ttl = ttlMs || this.DEFAULT_TTL;
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + ttl,
    });
  }

  /**
   * Delete value from cache
   */
  delete(key: string): void {
    this.cache.delete(key);
  }

  /**
   * Clear all cache
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Generate cache key from parameters
   */
  static key(...parts: (string | number | null | undefined)[]): string {
    return parts.filter(p => p != null).map(String).join(':');
  }
}

// Singleton instance
export const cache = new SimpleCache();

/**
 * Cache keys
 */
export const CACHE_KEYS = {
  embedding: (text: string) => `embedding:${text.substring(0, 100)}`,
  sql: (query: string, schemaHash: string) => `sql:${query.substring(0, 100)}:${schemaHash}`,
  summary: (query: string, sql: string, resultHash: string) => 
    `summary:${query.substring(0, 50)}:${sql.substring(0, 50)}:${resultHash}`,
};

/**
 * Generate hash for schema (simple hash for cache key)
 */
export function hashSchema(schemaContext: string): string {
  // Simple hash function
  let hash = 0;
  for (let i = 0; i < schemaContext.length; i++) {
    const char = schemaContext.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash).toString(36);
}

/**
 * Generate hash for results (for cache key)
 */
export function hashResults(results: any[]): string {
  if (results.length === 0) return 'empty';
  const firstRow = JSON.stringify(results[0]);
  const count = results.length;
  return `${count}:${firstRow.substring(0, 50)}`.replace(/[^a-z0-9]/gi, '');
}





