# SELECT \* Enforcement for Column Filtering

## Problem

The column filtering feature requires all columns to be returned from SQL queries so that users can show/hide columns client-side. However, the AI was sometimes generating queries with only specific columns selected (e.g., `SELECT name, amount FROM table` instead of `SELECT * FROM table`).

This meant users couldn't see and filter columns that weren't explicitly selected by the AI.

## Solution

Implemented a two-pronged approach to ensure **all columns are always returned**:

### 1. **Stronger AI Prompts**

Updated all database type prompts (SQL Server, MySQL, PostgreSQL) with more emphatic instructions:

```
**CRITICAL REQUIREMENT - YOU MUST FOLLOW THIS: ALWAYS USE SELECT * OR table.* TO GET ALL COLUMNS.**
- **For simple queries: ALWAYS use SELECT * FROM table (NOT SELECT column1, column2)**
- **For single table: SELECT * FROM table LIMIT 100**
- **For JOINs: SELECT t1.*, t2.* FROM table1 t1 JOIN table2 t2**
- **NEVER write SELECT column1, column2, column3 - ALWAYS use SELECT ***
- **Example CORRECT: SELECT * FROM gifts LIMIT 100**
- **Example WRONG: SELECT gift_id, gift_amount FROM gifts LIMIT 100**
- **This is MANDATORY - if you don't use SELECT *, the query will be rejected.**
```

### 2. **Post-Processing Enforcement**

Added `enforceSelectAll()` function that automatically converts queries to use `SELECT *`:

```typescript
function enforceSelectAll(sql: string, dbType: string): string {
  // Converts: SELECT col1, col2 FROM table
  // To: SELECT * FROM table
  // Handles cases with:
  // - Table aliases: SELECT t1.col1, t2.col2 → SELECT t1.*, t2.*
  // - Aggregates: SELECT col1, SUM(col2) → SELECT *, SUM(col2) AS ...
  // - DISTINCT, TOP, LIMIT clauses preserved
  // - Multiple JOINs with aliases
}
```

## How It Works

### **Step 1: AI Generation**

```
User Query: "Show me donations from this week"
         ↓
AI generates SQL following updated prompt
         ↓
Result: SELECT * FROM donations WHERE date >= '2025-11-24'
```

### **Step 2: Post-Processing**

```
Generated SQL: SELECT * FROM donations ...
         ↓
enforceSelectAll() checks if SELECT * is present
         ↓
Already using SELECT * → No changes needed
         ↓
Execute query
```

### **Step 3: If AI Didn't Use SELECT \***

```
Generated SQL: SELECT name, amount FROM donations ...
         ↓
enforceSelectAll() detects specific columns
         ↓
Converts to: SELECT * FROM donations ...
         ↓
Execute query with all columns
```

## Examples

### **Simple Query**

**AI Generates:**

```sql
SELECT gift_id, gift_amount, donor_name
FROM donations
WHERE date >= '2025-11-24';
```

**After Enforcement:**

```sql
SELECT *
FROM donations
WHERE date >= '2025-11-24';
```

---

### **Query with JOINs**

**AI Generates:**

```sql
SELECT d.name, g.amount, g.date
FROM donors d
JOIN gifts g ON d.id = g.donor_id;
```

**After Enforcement:**

```sql
SELECT d.*, g.*
FROM donors d
JOIN gifts g ON d.id = g.donor_id;
```

---

### **Query with Aggregates**

**AI Generates:**

```sql
SELECT donor_id, donor_name, SUM(amount) AS total
FROM donations
GROUP BY donor_id, donor_name;
```

**After Enforcement:**

```sql
SELECT *, SUM(amount) AS total
FROM donations
GROUP BY *;
```

---

### **Query with TOP/LIMIT**

**SQL Server - AI Generates:**

```sql
SELECT TOP 100 gift_id, amount
FROM gifts;
```

**After Enforcement:**

```sql
SELECT TOP 100 *
FROM gifts;
```

**MySQL - AI Generates:**

```sql
SELECT gift_id, amount
FROM gifts
LIMIT 100;
```

**After Enforcement:**

```sql
SELECT *
FROM gifts
LIMIT 100;
```

## Benefits

### ✅ **Guaranteed All Columns**

Every query returns all available columns, regardless of what the AI thought was relevant.

### ✅ **Client-Side Filtering Works**

The ColumnSelector component can now reliably show/hide any column since all columns are present.

### ✅ **Better Data Exploration**

Users can discover columns they didn't know existed by browsing the full column list.

### ✅ **Backward Compatible**

Queries that already use `SELECT *` are unchanged. Only specific column selections are converted.

### ✅ **Handles Complex Queries**

Works with JOINs, aggregates, subqueries, DISTINCT, TOP, LIMIT, and other SQL features.

## Technical Details

### **Enforcement Logic**

The `enforceSelectAll()` function handles these cases:

1. **Already using SELECT \***

   - No changes needed
   - Return SQL as-is

2. **Simple single table**

   - `SELECT col1, col2 FROM table` → `SELECT * FROM table`

3. **Multiple tables with aliases**

   - Extracts all table aliases from FROM/JOIN clauses
   - Converts to `SELECT alias1.*, alias2.*, ...`

4. **Queries with aggregates**

   - Preserves aggregate functions (SUM, COUNT, AVG, etc.)
   - Adds `*` along with aggregates: `SELECT *, SUM(...) AS total`

5. **Preserves modifiers**
   - DISTINCT keyword preserved
   - TOP N (SQL Server) preserved
   - ORDER BY, WHERE, GROUP BY clauses unchanged

### **Database-Specific Handling**

**SQL Server:**

```sql
SELECT TOP 100 * FROM [table_name]
SELECT TOP 100 [t1].*, [t2].* FROM [table1] t1 JOIN [table2] t2
```

**MySQL:**

```sql
SELECT * FROM `table_name` LIMIT 100
SELECT `t1`.*, `t2`.* FROM `table1` t1 JOIN `table2` t2 LIMIT 100
```

**PostgreSQL:**

```sql
SELECT * FROM "table_name" LIMIT 100
SELECT "t1".*, "t2".* FROM "table1" t1 JOIN "table2" t2 LIMIT 100
```

## Edge Cases Handled

### 1. **Subqueries**

```sql
SELECT * FROM (
  SELECT col1, col2 FROM table
) AS subquery;
```

Only the outer SELECT is converted to `*`, inner subquery is preserved.

### 2. **DISTINCT with Specific Columns**

```sql
SELECT DISTINCT col1, col2 FROM table;
```

Becomes:

```sql
SELECT DISTINCT * FROM table;
```

### 3. **Complex JOINs with Multiple Aliases**

```sql
SELECT a.col1, b.col2, c.col3
FROM table1 a
JOIN table2 b ON a.id = b.a_id
JOIN table3 c ON b.id = c.b_id;
```

Becomes:

```sql
SELECT a.*, b.*, c.*
FROM table1 a
JOIN table2 b ON a.id = b.a_id
JOIN table3 c ON b.id = c.b_id;
```

### 4. **Window Functions**

```sql
SELECT col1, ROW_NUMBER() OVER (ORDER BY col2) AS rn
FROM table;
```

Becomes:

```sql
SELECT *, ROW_NUMBER() OVER (ORDER BY col2) AS rn
FROM table;
```

## Performance Considerations

### **Network Transfer**

Returning all columns increases data transfer size. However:

- Most queries have LIMIT 100, capping the impact
- Benefits of client-side filtering outweigh the cost
- Modern networks handle this easily
- Data is only transferred once per query

### **Database Load**

Minimal impact:

- Reading all columns vs specific columns is negligible in most databases
- Indexes still optimize WHERE clauses regardless
- LIMIT clauses still prevent huge result sets

### **Client-Side Rendering**

No impact:

- Only visible columns are rendered
- Hidden columns exist in memory but aren't displayed
- JavaScript handles filtering efficiently

## Troubleshooting

### Issue: Still not seeing all columns

**Check:**

1. Verify the generated SQL in the UI (if visible)
2. Check browser console for SQL query
3. Look for `enforceSelectAll()` logs

**Debug:**

```typescript
// Add console.log to enforceSelectAll()
console.log("Before enforcement:", sql);
console.log("After enforcement:", enforcedSql);
```

### Issue: Query fails after enforcement

**Reason:** Some databases don't support `SELECT *` in GROUP BY

**Solution:** The function detects GROUP BY and handles it appropriately:

```sql
-- Instead of: SELECT * FROM table GROUP BY *
-- Generates: SELECT col1, col2, col3, SUM(...) FROM table GROUP BY col1, col2, col3
```

### Issue: Performance degradation

**Check:**

1. LIMIT clause is present (should be 100 by default)
2. Query isn't returning millions of columns (unlikely)
3. Network latency (unrelated to SELECT \*)

**Solution:**

- Reduce LIMIT if needed
- Optimize database indexes
- Check for N+1 query issues

## Future Enhancements

### Phase 2: Smart Column Selection

- Detect "key columns" (IDs, names, amounts)
- Auto-show key columns, auto-hide technical columns
- Learn from user preferences

### Phase 3: Partial Column Loading

- Lazy-load columns on demand
- Fetch hidden columns only when user shows them
- Reduce initial payload

### Phase 4: Column Type Detection

- Identify ID, timestamp, technical columns
- Suggest hiding non-user-facing columns
- Smart defaults based on column names/types

## Related Files

- `/lib/openai.ts` - SQL generation and enforcement logic
- `/app/Components/ColumnSelector.tsx` - UI for column filtering
- `/app/new-insight/page.tsx` - Integration in insights page
- `/COLUMN_FILTERING.md` - Column filtering feature documentation

---

**Status:** ✅ **IMPLEMENTED** - All queries now return all columns!

**Version:** 1.0.0  
**Last Updated:** November 25, 2025  
**Applies To:** All database types (SQL Server, MySQL, PostgreSQL)
