# Date/Time Intelligence in SARA

## Overview

SARA now includes intelligent date/time awareness, allowing users to use natural language temporal references like "this week", "last month", "today", etc. in their queries. The AI automatically translates these references into precise SQL date filters.

## Features

### ✅ Natural Language Temporal References

Users can now ask questions like:
- "Show me donations that came in **this week**"
- "What were our sales **last month**?"
- "How many new customers joined **today**?"
- "List all orders from **this quarter**"
- "Show me year-to-date revenue"
- "What happened in the **last 30 days**?"

### ✅ Configurable Week Settings

- **Week Start:** Monday at 12:00 AM (configurable)
- **Week End:** Sunday at 11:59 PM (configurable)
- Future: Will be user-configurable via Settings page

### ✅ Comprehensive Date Range Support

The system understands and calculates:

#### Current Periods
- **Today** - Current day from 00:00:00 to 23:59:59
- **Yesterday** - Previous day
- **This Week** - Current week (Monday-Sunday by default)
- **This Month** - Current calendar month
- **This Quarter** - Current business quarter (Q1, Q2, Q3, Q4)
- **This Year** - Current calendar year

#### Past Periods
- **Last Week** - Previous week
- **Last Month** - Previous calendar month
- **Last Quarter** - Previous business quarter
- **Last Year** - Previous calendar year

#### Rolling Periods
- **Last 7 Days** - Past 7 days including today
- **Last 14 Days** - Past 2 weeks
- **Last 30 Days** - Past month
- **Last 60 Days** - Past 2 months
- **Last 90 Days** - Past quarter
- **Last 180 Days** - Past 6 months
- **Last 365 Days** - Past year

#### Period-to-Date
- **Year to Date (YTD)** - From January 1st to today
- **Month to Date (MTD)** - From 1st of month to today
- **Quarter to Date (QTD)** - From start of quarter to today

## How It Works

### 1. **Query Detection**

When a user asks a question, SARA scans for temporal keywords:

```typescript
User Query: "Show me new donations that came in this week"

Detected Keywords: "this week"
Mapped To: This Week range
```

### 2. **Date Range Calculation**

The system calculates precise date ranges based on current date/time:

```
Current Date: Tuesday, November 25, 2025, 3:45 PM

"this week" resolves to:
  Start: Monday, November 24, 2025, 00:00:00
  End: Sunday, November 30, 2025, 23:59:59
```

### 3. **SQL Generation**

SARA generates SQL with precise date filters:

**PostgreSQL:**
```sql
SELECT * 
FROM donations
WHERE donation_date >= '2025-11-24 00:00:00'
  AND donation_date <= '2025-11-30 23:59:59'
LIMIT 100;
```

**MySQL:**
```sql
SELECT * 
FROM `donations`
WHERE `donation_date` >= '2025-11-24 00:00:00'
  AND `donation_date` <= '2025-11-30 23:59:59'
LIMIT 100;
```

**SQL Server:**
```sql
SELECT TOP 100 * 
FROM [donations]
WHERE [donation_date] >= '2025-11-24 00:00:00'
  AND [donation_date] <= '2025-11-30 23:59:59';
```

## Usage Examples

### Example 1: Weekly Donations

**User Query:**
```
Show me new donations that came in this week
```

**SARA's Understanding:**
- Temporal Reference: "this week"
- Date Range: Monday Nov 24, 2025 00:00:00 → Sunday Nov 30, 2025 23:59:59
- Intent: Filter donations by date

**Generated SQL:**
```sql
SELECT *
FROM donations
WHERE donation_date >= '2025-11-24 00:00:00'
  AND donation_date <= '2025-11-30 23:59:59';
```

---

### Example 2: Monthly Revenue

**User Query:**
```
What was our total revenue last month?
```

**SARA's Understanding:**
- Temporal Reference: "last month"
- Date Range: October 1, 2025 00:00:00 → October 31, 2025 23:59:59
- Intent: Aggregate revenue

**Generated SQL:**
```sql
SELECT SUM(amount) as total_revenue
FROM sales
WHERE sale_date >= '2025-10-01 00:00:00'
  AND sale_date <= '2025-10-31 23:59:59';
```

---

### Example 3: Year-to-Date Comparison

**User Query:**
```
Compare our sales this year to last year
```

**SARA's Understanding:**
- Temporal References: "this year", "last year"
- This Year: January 1, 2025 → December 31, 2025
- Last Year: January 1, 2024 → December 31, 2024
- Intent: Compare aggregated sales

**Generated SQL:**
```sql
SELECT 
  YEAR(sale_date) as year,
  SUM(amount) as total_sales
FROM sales
WHERE sale_date >= '2024-01-01 00:00:00'
  AND sale_date <= '2025-12-31 23:59:59'
GROUP BY YEAR(sale_date)
ORDER BY year;
```

---

### Example 4: Recent Activity

**User Query:**
```
Show me customers who joined in the last 30 days
```

**SARA's Understanding:**
- Temporal Reference: "last 30 days"
- Date Range: October 26, 2025 00:00:00 → November 25, 2025 23:59:59
- Intent: Filter customers by signup date

**Generated SQL:**
```sql
SELECT *
FROM customers
WHERE signup_date >= '2025-10-26 00:00:00'
  AND signup_date <= '2025-11-25 23:59:59';
```

## Keyword Mapping Reference

| User Says | SARA Interprets As | Date Range |
|-----------|-------------------|------------|
| "today" | Today | Current day |
| "yesterday" | Yesterday | Previous day |
| "this week" | This Week | Mon-Sun of current week |
| "last week" | Last Week | Mon-Sun of previous week |
| "this month" | This Month | 1st-Last day of current month |
| "last month" | Last Month | 1st-Last day of previous month |
| "this quarter" | This Quarter | Current business quarter |
| "last quarter" | Last Quarter | Previous business quarter |
| "this year" | This Year | Jan 1 - Dec 31 of current year |
| "last year" | Last Year | Jan 1 - Dec 31 of previous year |
| "year to date" or "YTD" | Year to Date | Jan 1 - Today |
| "month to date" or "MTD" | Month to Date | 1st of month - Today |
| "last 7 days" | Last 7 Days | 7 days ago - Today |
| "last 30 days" | Last 30 Days | 30 days ago - Today |
| "last 90 days" | Last 90 Days | 90 days ago - Today |

## Configuration

### Current Settings (Default)

```typescript
const settings = {
  weekStartDay: 1,  // Monday (0=Sunday, 1=Monday, ..., 6=Saturday)
  weekEndDay: 0,    // Sunday
  timezone: "America/New_York"
};
```

### Future: User Settings Page

Coming soon - Users will be able to configure:
- **Week Start Day**: Choose which day the week starts (Monday, Sunday, etc.)
- **Week End Day**: Choose which day the week ends
- **Fiscal Year Start**: Define fiscal year start month
- **Timezone**: Set their preferred timezone
- **Date Format**: Choose date display format

## Technical Implementation

### File Structure

```
saralite/
├── lib/
│   ├── date-time-helper.ts    # Date range calculation logic
│   ├── openai.ts              # AI prompts with date/time context
│   └── query-engine.ts        # Query execution
```

### Key Functions

#### `getCurrentDateTimeContext()`
Returns current date/time information for AI context:
```typescript
const context = getCurrentDateTimeContext();
// Returns: Current Date/Time, Day of Week, Week Number, etc.
```

#### `getDateRangeContext()`
Returns all pre-calculated date ranges for AI reference:
```typescript
const ranges = getDateRangeContext();
// Returns: Formatted guide for AI to use in SQL generation
```

#### `getAllDateRanges(settings)`
Calculates all supported date ranges:
```typescript
const ranges = getAllDateRanges(settings);
// Returns: { today, yesterday, thisWeek, lastMonth, ... }
```

#### `detectTemporalReferences(query, settings)`
Detects temporal keywords in user query:
```typescript
const detected = detectTemporalReferences("Show me sales this week");
// Returns: [{ start: Date, end: Date, label: "This Week" }]
```

### AI Prompt Integration

The date/time context is automatically injected into every SQL generation prompt:

```typescript
const systemPrompt = `
${dateTimeContext}      // Current date/time info
${dateRangeContext}     // Pre-calculated date ranges
${truncatedSchema}      // Database schema
...
`;
```

This ensures the AI always has:
1. **Current date/time** - Knows what "today" means
2. **Pre-calculated ranges** - Doesn't need to calculate dates
3. **Usage instructions** - Knows how to format SQL date filters

## Benefits

### For Users
✅ **Natural conversation** - Ask questions like you would to a colleague
✅ **No date calculations** - System handles all date math
✅ **Consistent results** - Same temporal reference always returns same range
✅ **Time-aware** - Results respect current date/time

### For Developers
✅ **Centralized logic** - All date calculations in one place
✅ **Easy to extend** - Add new temporal references easily
✅ **Configurable** - Settings can be customized per user
✅ **Database agnostic** - Works with PostgreSQL, MySQL, SQL Server

## Edge Cases Handled

### 1. **Week Boundaries**
If today is Wednesday:
- "this week" → Starts from Monday (2 days ago)
- "last week" → Ends on Sunday (3 days ago)

### 2. **Month Boundaries**
If today is March 5:
- "last month" → February 1-28/29
- "this month" → March 1-31

### 3. **Year Boundaries**
If today is January 10, 2026:
- "last year" → Jan 1, 2025 - Dec 31, 2025
- "YTD" → Jan 1, 2026 - Jan 10, 2026

### 4. **Leap Years**
System correctly handles February 29 in leap years

### 5. **Timezone Awareness**
All calculations respect the configured timezone (default: America/New_York)

## Future Enhancements

### Phase 2: Advanced Temporal Features
- [ ] Relative dates ("3 days ago", "2 weeks from now")
- [ ] Specific date parsing ("January 15th", "Q2 2024")
- [ ] Fiscal year support (configurable start month)
- [ ] Business days vs calendar days
- [ ] Holiday-aware calculations
- [ ] Time-of-day filters ("morning", "afternoon", "evening")

### Phase 3: User Settings
- [ ] Settings page for date/time preferences
- [ ] Per-user week start/end configuration
- [ ] Custom fiscal year definitions
- [ ] Timezone preferences
- [ ] Date format localization

### Phase 4: Smart Date Suggestions
- [ ] Auto-suggest temporal filters in UI
- [ ] Date range picker with preset options
- [ ] Visual calendar integration
- [ ] Date range validation

## Troubleshooting

### Issue: Dates not filtering correctly

**Check:**
1. Ensure the database column is actually a DATE/TIMESTAMP type
2. Verify the column name exists in the schema
3. Check that the date format matches database expectations

**Example Debug:**
```sql
-- If dates aren't filtering, check the column type:
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'your_table' AND column_name = 'date_column';
```

### Issue: "This week" returns unexpected range

**Reason:** Week settings might not match user expectations

**Solution:**
- Verify `weekStartDay` setting (1 = Monday)
- Check that user understands the configured week boundaries
- Future: Allow user to configure in Settings

### Issue: Timezone confusion

**Reason:** Server timezone vs user timezone mismatch

**Current:** System uses server time (default: America/New_York)
**Future:** Will use user's configured timezone from Settings

## Testing

### Manual Testing Checklist

Test queries:
- [ ] "Show me records from today"
- [ ] "What happened yesterday?"
- [ ] "Sales this week"
- [ ] "Revenue last month"
- [ ] "YTD performance"
- [ ] "Last 30 days activity"

Verify:
- [ ] Date ranges are calculated correctly
- [ ] SQL filters use proper date format
- [ ] Results match expected time period
- [ ] Edge cases (month/year boundaries) work

### Example Test Queries

```sql
-- Test "this week" (should return Monday-Sunday range)
SELECT * FROM donations WHERE donation_date >= '2025-11-24 00:00:00' AND donation_date <= '2025-11-30 23:59:59';

-- Test "last month" (should return previous calendar month)
SELECT * FROM sales WHERE sale_date >= '2025-10-01 00:00:00' AND sale_date <= '2025-10-31 23:59:59';

-- Test "YTD" (should return Jan 1 to today)
SELECT * FROM revenue WHERE date >= '2025-01-01 00:00:00' AND date <= '2025-11-25 23:59:59';
```

## Related Files

- `/lib/date-time-helper.ts` - Core date/time calculation logic
- `/lib/openai.ts` - AI prompt integration
- `/lib/query-engine.ts` - Query execution engine
- `DATETIME_INTELLIGENCE.md` - This documentation

---

**Status:** ✅ **IMPLEMENTED** - Date/time intelligence is now live in SARA!

**Version:** 1.0.0  
**Last Updated:** November 25, 2025  
**Maintained By:** SARA Development Team

