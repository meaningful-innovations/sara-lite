/**
 * Date/Time Intelligence Helper
 * 
 * Provides date range calculations for natural language temporal references.
 * Supports user-configurable week start/end settings.
 */

export interface DateRange {
  start: Date;
  end: Date;
  label: string;
}

export interface DateTimeSettings {
  weekStartDay: number; // 0 = Sunday, 1 = Monday, etc.
  weekEndDay: number;   // 0 = Sunday, 6 = Saturday, etc.
  timezone?: string;     // e.g., "America/New_York"
}

// Default settings: Week starts Monday, ends Sunday
export const DEFAULT_DATETIME_SETTINGS: DateTimeSettings = {
  weekStartDay: 1, // Monday
  weekEndDay: 0,   // Sunday
  timezone: "America/New_York",
};

/**
 * Get the current date/time context for AI
 */
export function getCurrentDateTimeContext(settings: DateTimeSettings = DEFAULT_DATETIME_SETTINGS): string {
  const now = new Date();
  
  return `
# CURRENT DATE/TIME CONTEXT

**Current Date/Time:** ${now.toLocaleString('en-US', { 
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short'
  })}

**ISO Format:** ${now.toISOString()}
**Unix Timestamp:** ${now.getTime()}
**Day of Week:** ${now.toLocaleDateString('en-US', { weekday: 'long' })}
**Week Number:** ${getWeekNumber(now)}
**Year:** ${now.getFullYear()}
**Month:** ${now.getMonth() + 1} (${now.toLocaleDateString('en-US', { month: 'long' })})
**Day:** ${now.getDate()}

**Week Settings:**
- Week starts on: ${getDayName(settings.weekStartDay)}
- Week ends on: ${getDayName(settings.weekEndDay)}
`.trim();
}

/**
 * Get all relevant date ranges for common temporal references
 */
export function getAllDateRanges(settings: DateTimeSettings = DEFAULT_DATETIME_SETTINGS): Record<string, DateRange> {
  return {
    // Current periods
    today: getToday(),
    yesterday: getYesterday(),
    thisWeek: getThisWeek(settings),
    thisMonth: getThisMonth(),
    thisQuarter: getThisQuarter(),
    thisYear: getThisYear(),
    
    // Last periods
    lastWeek: getLastWeek(settings),
    lastMonth: getLastMonth(),
    lastQuarter: getLastQuarter(),
    lastYear: getLastYear(),
    
    // Last N days
    last7Days: getLastNDays(7),
    last14Days: getLastNDays(14),
    last30Days: getLastNDays(30),
    last60Days: getLastNDays(60),
    last90Days: getLastNDays(90),
    last180Days: getLastNDays(180),
    last365Days: getLastNDays(365),
    
    // Year to date
    yearToDate: getYearToDate(),
    
    // Month to date
    monthToDate: getMonthToDate(),
    
    // Quarter to date
    quarterToDate: getQuarterToDate(),
  };
}

/**
 * Generate SQL-friendly date range documentation for AI
 */
export function getDateRangeContext(settings: DateTimeSettings = DEFAULT_DATETIME_SETTINGS): string {
  const ranges = getAllDateRanges(settings);
  
  let context = `
# DATE RANGE REFERENCE

When the user mentions temporal references like "this week", "last month", etc., use these calculated date ranges:

`;

  Object.entries(ranges).forEach(([key, range]) => {
    context += `
**${range.label}:**
- Start: ${formatDateForSQL(range.start)} (${range.start.toLocaleDateString('en-US')})
- End: ${formatDateForSQL(range.end)} (${range.end.toLocaleDateString('en-US')})
`;
  });

  context += `

# HOW TO USE DATE RANGES IN SQL

1. **For PostgreSQL:**
   \`\`\`sql
   WHERE date_column >= '${formatDateForSQL(ranges.thisWeek.start)}'
     AND date_column <= '${formatDateForSQL(ranges.thisWeek.end)}'
   \`\`\`

2. **For MySQL:**
   \`\`\`sql
   WHERE date_column >= '${formatDateForSQL(ranges.thisWeek.start)}'
     AND date_column <= '${formatDateForSQL(ranges.thisWeek.end)}'
   \`\`\`

3. **For SQL Server:**
   \`\`\`sql
   WHERE date_column >= '${formatDateForSQL(ranges.thisWeek.start)}'
     AND date_column <= '${formatDateForSQL(ranges.thisWeek.end)}'
   \`\`\`

# TEMPORAL KEYWORDS MAPPING

When user says:
- "today" → Use Today range
- "yesterday" → Use Yesterday range
- "this week" → Use This Week range
- "last week" → Use Last Week range
- "this month" → Use This Month range
- "last month" → Use Last Month range
- "this quarter" → Use This Quarter range
- "last quarter" → Use Last Quarter range
- "this year" → Use This Year range
- "last year" → Use Last Year range
- "year to date" or "YTD" → Use Year to Date range
- "month to date" or "MTD" → Use Month to Date range
- "last 7 days" or "past week" → Use Last 7 Days range
- "last 30 days" or "past month" → Use Last 30 Days range
- "last 90 days" → Use Last 90 Days range

# IMPORTANT RULES

1. **Include both start AND end dates** in your WHERE clause
2. **Use >= for start date** (inclusive)
3. **Use <= for end date** (inclusive, includes end of day)
4. **Always use the exact date strings provided above**
5. **Do not calculate dates yourself** - use the pre-calculated ranges
`;

  return context.trim();
}

/**
 * Helper function to format date for SQL (YYYY-MM-DD HH:MM:SS)
 */
function formatDateForSQL(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

/**
 * Get day name from day number
 */
function getDayName(dayNumber: number): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[dayNumber];
}

/**
 * Get ISO week number
 */
function getWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

/**
 * Get start of day (00:00:00)
 */
function getStartOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Get end of day (23:59:59.999)
 */
function getEndOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

/**
 * Get today's date range
 */
export function getToday(): DateRange {
  const now = new Date();
  return {
    start: getStartOfDay(now),
    end: getEndOfDay(now),
    label: "Today",
  };
}

/**
 * Get yesterday's date range
 */
export function getYesterday(): DateRange {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  
  return {
    start: getStartOfDay(yesterday),
    end: getEndOfDay(yesterday),
    label: "Yesterday",
  };
}

/**
 * Get this week's date range (respects settings)
 */
export function getThisWeek(settings: DateTimeSettings = DEFAULT_DATETIME_SETTINGS): DateRange {
  const now = new Date();
  const currentDay = now.getDay();
  const { weekStartDay } = settings;
  
  // Calculate days difference to get to week start
  let daysToWeekStart = currentDay - weekStartDay;
  if (daysToWeekStart < 0) {
    daysToWeekStart += 7;
  }
  
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - daysToWeekStart);
  
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  
  return {
    start: getStartOfDay(weekStart),
    end: getEndOfDay(weekEnd),
    label: "This Week",
  };
}

/**
 * Get last week's date range (respects settings)
 */
export function getLastWeek(settings: DateTimeSettings = DEFAULT_DATETIME_SETTINGS): DateRange {
  const thisWeek = getThisWeek(settings);
  const lastWeekStart = new Date(thisWeek.start);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);
  
  const lastWeekEnd = new Date(thisWeek.start);
  lastWeekEnd.setDate(lastWeekEnd.getDate() - 1);
  
  return {
    start: getStartOfDay(lastWeekStart),
    end: getEndOfDay(lastWeekEnd),
    label: "Last Week",
  };
}

/**
 * Get this month's date range
 */
export function getThisMonth(): DateRange {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  
  return {
    start: getStartOfDay(monthStart),
    end: getEndOfDay(monthEnd),
    label: "This Month",
  };
}

/**
 * Get last month's date range
 */
export function getLastMonth(): DateRange {
  const now = new Date();
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  
  return {
    start: getStartOfDay(lastMonthStart),
    end: getEndOfDay(lastMonthEnd),
    label: "Last Month",
  };
}

/**
 * Get this quarter's date range
 */
export function getThisQuarter(): DateRange {
  const now = new Date();
  const quarter = Math.floor(now.getMonth() / 3);
  const quarterStart = new Date(now.getFullYear(), quarter * 3, 1);
  const quarterEnd = new Date(now.getFullYear(), quarter * 3 + 3, 0);
  
  return {
    start: getStartOfDay(quarterStart),
    end: getEndOfDay(quarterEnd),
    label: "This Quarter",
  };
}

/**
 * Get last quarter's date range
 */
export function getLastQuarter(): DateRange {
  const now = new Date();
  const quarter = Math.floor(now.getMonth() / 3);
  const lastQuarter = quarter === 0 ? 3 : quarter - 1;
  const year = quarter === 0 ? now.getFullYear() - 1 : now.getFullYear();
  
  const quarterStart = new Date(year, lastQuarter * 3, 1);
  const quarterEnd = new Date(year, lastQuarter * 3 + 3, 0);
  
  return {
    start: getStartOfDay(quarterStart),
    end: getEndOfDay(quarterEnd),
    label: "Last Quarter",
  };
}

/**
 * Get this year's date range
 */
export function getThisYear(): DateRange {
  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const yearEnd = new Date(now.getFullYear(), 11, 31);
  
  return {
    start: getStartOfDay(yearStart),
    end: getEndOfDay(yearEnd),
    label: "This Year",
  };
}

/**
 * Get last year's date range
 */
export function getLastYear(): DateRange {
  const now = new Date();
  const yearStart = new Date(now.getFullYear() - 1, 0, 1);
  const yearEnd = new Date(now.getFullYear() - 1, 11, 31);
  
  return {
    start: getStartOfDay(yearStart),
    end: getEndOfDay(yearEnd),
    label: "Last Year",
  };
}

/**
 * Get last N days range
 */
export function getLastNDays(n: number): DateRange {
  const now = new Date();
  const startDate = new Date(now);
  startDate.setDate(now.getDate() - n + 1);
  
  return {
    start: getStartOfDay(startDate),
    end: getEndOfDay(now),
    label: `Last ${n} Days`,
  };
}

/**
 * Get year to date range
 */
export function getYearToDate(): DateRange {
  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 1);
  
  return {
    start: getStartOfDay(yearStart),
    end: getEndOfDay(now),
    label: "Year to Date",
  };
}

/**
 * Get month to date range
 */
export function getMonthToDate(): DateRange {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  
  return {
    start: getStartOfDay(monthStart),
    end: getEndOfDay(now),
    label: "Month to Date",
  };
}

/**
 * Get quarter to date range
 */
export function getQuarterToDate(): DateRange {
  const now = new Date();
  const quarter = Math.floor(now.getMonth() / 3);
  const quarterStart = new Date(now.getFullYear(), quarter * 3, 1);
  
  return {
    start: getStartOfDay(quarterStart),
    end: getEndOfDay(now),
    label: "Quarter to Date",
  };
}

/**
 * Parse user query for temporal references and return detected ranges
 */
export function detectTemporalReferences(query: string, settings: DateTimeSettings = DEFAULT_DATETIME_SETTINGS): DateRange[] {
  const lowerQuery = query.toLowerCase();
  const detected: DateRange[] = [];
  const ranges = getAllDateRanges(settings);
  
  // Check for each temporal keyword
  if (lowerQuery.includes('today')) {
    detected.push(ranges.today);
  }
  if (lowerQuery.includes('yesterday')) {
    detected.push(ranges.yesterday);
  }
  if (lowerQuery.includes('this week')) {
    detected.push(ranges.thisWeek);
  }
  if (lowerQuery.includes('last week')) {
    detected.push(ranges.lastWeek);
  }
  if (lowerQuery.includes('this month')) {
    detected.push(ranges.thisMonth);
  }
  if (lowerQuery.includes('last month')) {
    detected.push(ranges.lastMonth);
  }
  if (lowerQuery.includes('this quarter')) {
    detected.push(ranges.thisQuarter);
  }
  if (lowerQuery.includes('last quarter')) {
    detected.push(ranges.lastQuarter);
  }
  if (lowerQuery.includes('this year')) {
    detected.push(ranges.thisYear);
  }
  if (lowerQuery.includes('last year')) {
    detected.push(ranges.lastYear);
  }
  if (lowerQuery.includes('year to date') || lowerQuery.includes('ytd')) {
    detected.push(ranges.yearToDate);
  }
  if (lowerQuery.includes('month to date') || lowerQuery.includes('mtd')) {
    detected.push(ranges.monthToDate);
  }
  if (lowerQuery.includes('quarter to date') || lowerQuery.includes('qtd')) {
    detected.push(ranges.quarterToDate);
  }
  
  // Check for "last N days" patterns
  const last7Match = lowerQuery.match(/last\s+7\s+days|past\s+week/);
  if (last7Match) {
    detected.push(ranges.last7Days);
  }
  
  const last30Match = lowerQuery.match(/last\s+30\s+days|past\s+month|past\s+30/);
  if (last30Match) {
    detected.push(ranges.last30Days);
  }
  
  const last90Match = lowerQuery.match(/last\s+90\s+days|past\s+90|past\s+quarter/);
  if (last90Match) {
    detected.push(ranges.last90Days);
  }
  
  return detected;
}

