# SARA Agents Reports - Worksheet View

## Overview

The Reports section provides a **consolidated worksheet view** for each SARA Agent, displaying all historical runs with timestamp headers in a spreadsheet-like format. This gives users a comprehensive view of their automated data over time.

---

## 🎯 Key Features

### 1. **Dedicated Worksheets**
Each agent has its own worksheet that consolidates all run results in one place.

### 2. **Timestamp Headers**
Every run is clearly marked with a timestamp header showing:
- Run number (newest to oldest)
- Full date and time (e.g., "Mon, Jan 20, 2025, 6:00 AM")
- Row count for that run

### 3. **Two View Modes**

#### **Stacked View** (Default)
- All runs displayed vertically, one after another
- Each run has its own table with timestamp header
- Easy to scroll through chronological data
- Perfect for comparing data across different time periods

#### **Tabs View**
- Quick navigation between runs using tabs at the top
- Click any tab to jump to that specific run
- Compact view for reviewing individual runs
- Shows row count in each tab

### 4. **Auto-Refresh**
- Toggle auto-refresh to update worksheet every 30 seconds
- Useful for monitoring active agents
- Visual indicator (spinning icon) when enabled
- Automatically fetches new runs without page reload

### 5. **CSV Export**
- One-click export of entire worksheet to CSV
- Includes all runs with timestamp headers
- Preserves data structure and formatting
- Download format: `{agent-name}_worksheet_{timestamp}.csv`

### 6. **Unified Column Schema**
- Automatically merges columns from all runs
- Handles schema changes gracefully
- Shows "-" for missing values
- Maintains data integrity across runs

---

## 📍 Navigation

### Access Reports

**From Main Agents Page:**
```
/sara-agents → Click "View Reports" button
```

**From Agent History:**
```
/sara-agents/[id] → Click "View Worksheet" button
```

**Direct URL:**
```
/sara-agents/reports → List all agent worksheets
/sara-agents/reports/[id] → View specific agent worksheet
```

---

## 🖼️ UI Layout

### Reports Index (`/sara-agents/reports`)

**Grid of Agent Cards:**
- Agent name and description
- Active/Inactive status badge
- Frequency (Daily/Weekly/Monthly)
- Last run timestamp
- Click any card to open its worksheet

### Agent Worksheet (`/sara-agents/reports/[id]`)

**Header Section:**
- Agent name and status
- Total runs count
- Run frequency
- Total rows across all runs
- Auto-refresh toggle
- Export CSV button

**View Mode Toggle:**
- Switch between Stacked and Tabs view

**Worksheet Data:**
- Stacked: All runs displayed sequentially
- Tabs: Navigate between individual runs
- Each run shows:
  - Timestamp header
  - Run number
  - Row count
  - Full data table with all columns

---

## 💾 Data Format

### Worksheet Structure

```typescript
interface WorksheetData {
  timestamp: string;      // ISO timestamp of run
  rows: any[];            // Array of data rows from query result
}
```

### Example Worksheet View

```
┌─────────────────────────────────────────────────────┐
│ Run #3                                              │
│ Mon, Jan 20, 2025, 6:00 AM                         │
│ Rows: 45                                            │
├────┬──────────┬────────┬──────────┬────────────────┤
│ #  │ Name     │ Amount │ Date     │ Category       │
├────┼──────────┼────────┼──────────┼────────────────┤
│ 1  │ John Doe │ 1000   │ 01/20/25 │ Donation       │
│ 2  │ Jane...  │ 2500   │ 01/20/25 │ Grant          │
└────┴──────────┴────────┴──────────┴────────────────┘

┌─────────────────────────────────────────────────────┐
│ Run #2                                              │
│ Sun, Jan 19, 2025, 6:00 AM                         │
│ Rows: 38                                            │
├────┬──────────┬────────┬──────────┬────────────────┤
│ #  │ Name     │ Amount │ Date     │ Category       │
├────┼──────────┼────────┼──────────┼────────────────┤
│ 1  │ Alice... │ 500    │ 01/19/25 │ Donation       │
│ 2  │ Bob...   │ 1200   │ 01/19/25 │ Membership     │
└────┴──────────┴────────┴──────────┴────────────────┘
```

---

## 🔄 How It Works

### Data Collection

1. Agent runs automatically or manually
2. Results stored in `sara_agent_runs` table
3. Each run includes:
   - Full query results (JSON)
   - Timestamp
   - Row count
   - Status

### Worksheet Generation

1. Fetch all successful runs for agent
2. Parse JSON data from each run
3. Collect all unique columns across runs
4. Build unified column schema
5. Display runs with timestamp headers
6. Order: newest runs first

### Real-Time Updates

- Auto-refresh polls every 30 seconds
- Fetches new runs automatically
- Updates worksheet without page reload
- Preserves scroll position

---

## 📤 Export Functionality

### CSV Export Format

```csv
"Run 3: Mon, Jan 20, 2025, 6:00 AM"
"Name","Amount","Date","Category"
"John Doe","1000","01/20/25","Donation"
"Jane Smith","2500","01/20/25","Grant"
...

"Run 2: Sun, Jan 19, 2025, 6:00 AM"
"Name","Amount","Date","Category"
"Alice Johnson","500","01/19/25","Donation"
"Bob Williams","1200","01/19/25","Membership"
...
```

### Export Features

- All runs included in single CSV file
- Timestamp headers separate each run
- Column headers for each section
- Empty values shown as blank cells
- Handles special characters and quotes
- UTF-8 encoding for international characters

---

## 🎨 Visual Design

### Color Coding

- **Primary Headers**: Highlighted background for timestamp sections
- **Hover States**: Row highlighting on mouse over
- **Status Badges**: Green (Active), Gray (Inactive)
- **Number Column**: Muted color, monospace font
- **Borders**: Subtle borders between cells and sections

### Responsive Design

- **Desktop**: Full table view with all columns
- **Tablet**: Horizontal scroll for wide tables
- **Mobile**: Stacked cards with key columns

### Dark Mode Support

- Fully compatible with SARA's dark theme
- Proper contrast for readability
- Theme-aware colors for all elements

---

## 🔍 Use Cases

### 1. **Daily Sales Report**
```
Agent: "Daily Sales Summary"
Frequency: Daily at 6 AM
Worksheet shows: Each day's sales in chronological order
Use case: Track sales trends, compare day-over-day
```

### 2. **Weekly Donor Activity**
```
Agent: "Weekly Donor Report"
Frequency: Weekly on Monday
Worksheet shows: Week-by-week donor engagement data
Use case: Monitor donor retention, identify trends
```

### 3. **Monthly KPIs**
```
Agent: "Monthly KPI Dashboard"
Frequency: Monthly on 1st
Worksheet shows: Month-by-month key metrics
Use case: Track performance over time, year-over-year comparison
```

### 4. **Hourly System Metrics**
```
Agent: "System Health Check"
Frequency: Hourly
Worksheet shows: Hourly metrics for last 24 hours
Use case: Monitor system performance, detect anomalies
```

---

## 💡 Tips & Best Practices

### For Users

1. **Use Descriptive Agent Names**: Makes worksheets easier to identify
2. **Enable Auto-Refresh**: Stay up-to-date during active monitoring
3. **Export Regularly**: Create backups of important historical data
4. **Stacked View for Analysis**: Best for comparing data across time
5. **Tabs View for Quick Review**: Fast navigation to specific runs

### For Administrators

1. **Monitor Worksheet Size**: Large result sets may slow rendering
2. **Consider Data Retention**: Implement archival for old runs
3. **Schema Consistency**: Keep query structure consistent for cleaner worksheets
4. **Run Frequency**: Balance between data freshness and storage

---

## 🚀 Future Enhancements

Potential improvements:

- [ ] Filter/search within worksheet data
- [ ] Column sorting and reordering
- [ ] Data visualization charts overlaid on worksheet
- [ ] Compare two runs side-by-side
- [ ] Cell-level formatting (colors, bold, etc.)
- [ ] Freeze header row while scrolling
- [ ] Pagination for very large datasets
- [ ] Custom column visibility toggles
- [ ] Download as Excel (.xlsx) in addition to CSV
- [ ] Share worksheet links with specific permissions
- [ ] Email worksheet as attachment on schedule
- [ ] Annotations/notes on specific runs
- [ ] Formula support (sum, average, etc.)

---

## 🔧 Technical Details

### File Structure

```
app/
  sara-agents/
    reports/
      page.tsx                  # Reports index (list of agents)
      [id]/
        page.tsx                # Individual agent worksheet
```

### API Endpoints Used

```
GET /api/sara-agents              # List all agents
GET /api/sara-agents/[id]/runs    # Get run history for agent
```

### Key Components

- **Reports Index**: Grid layout with agent cards
- **Worksheet View**: Data table with timestamp headers
- **View Mode Toggle**: Switch between stacked/tabs
- **Auto-Refresh**: Polling mechanism for live updates
- **CSV Export**: Client-side CSV generation and download

### Performance Considerations

- Runs are fetched once on page load
- Auto-refresh uses efficient polling
- Large datasets may require pagination (future)
- CSV export happens client-side (no server load)

---

## 📋 Summary

The Reports feature transforms SARA Agents from simple automation into a powerful **time-series data tracking system**. Users get:

✅ **Consolidated View**: All historical data in one place  
✅ **Clear Organization**: Timestamp headers for each run  
✅ **Flexible Views**: Stacked or tabbed navigation  
✅ **Live Updates**: Auto-refresh for real-time monitoring  
✅ **Easy Export**: One-click CSV download  
✅ **Professional Design**: Clean, spreadsheet-like interface  

Perfect for tracking trends, monitoring KPIs, and maintaining historical records of automated queries.

---

**Version:** 1.0.0  
**Last Updated:** November 2025  
**Related Documentation:** `SARA_AGENTS_README.md`, `SARA_AGENTS_IMPLEMENTATION.md`

