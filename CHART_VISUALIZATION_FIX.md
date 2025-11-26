# Chart Visualization Fix for SARA Agents

## Problem

The SARA Agent reports page was **always displaying data as tables**, even when the agent was configured to output as `BAR_CHART` or `PIE_CHART`. The `outputType` setting was being stored in the database but not being used to render different visualizations.

## Root Cause

The reports page (`app/sara-agents/reports/[id]/page.tsx`) had hardcoded table rendering logic and didn't check the `outputType` field to determine how to display the data.

## Solution

### 1. **Added Chart.js Components**

- Imported `Bar` and `Pie` components from `react-chartjs-2`
- Registered required Chart.js modules (CategoryScale, LinearScale, BarElement, ArcElement, etc.)
- Imported chart configuration from `app/lib/chartConfig.ts`

### 2. **Created Data Preparation Function**

Added `prepareChartData()` function that:

- Identifies label columns (first string column) and value columns (numeric columns)
- For **Pie Charts**: Uses the first numeric column
- For **Bar Charts**: Can display multiple numeric columns as different colored bars
- Returns formatted data compatible with Chart.js

### 3. **Created Visualization Renderer**

Added `renderVisualization()` function that:

- Checks the `outputType` for each run
- Renders **Table** for `outputType: 'TABLE'`
- Renders **Bar Chart** for `outputType: 'BAR_CHART'`
- Renders **Pie Chart** for `outputType: 'PIE_CHART'`
- Falls back to table if chart data can't be prepared (e.g., no numeric columns)

### 4. **Enhanced User Experience**

For chart visualizations:

- Charts are displayed at 400px height for optimal viewing
- A collapsible "Show Data Table" button appears below charts
- Users can toggle between the visual chart and the raw data table
- The table shows all rows when expanded from the chart view

### 5. **Per-Run Output Type**

- Each run now uses its own `outputType` (stored in the database)
- This handles cases where an agent's configuration was changed after some runs were created
- Old runs display with their original visualization type

## How It Works

### Data Flow

```
1. Agent runs with outputType: 'BAR_CHART'
   ↓
2. Run result stored in database with outputType
   ↓
3. Reports page fetches runs (including outputType)
   ↓
4. processWorksheetData() extracts outputType per run
   ↓
5. renderVisualization() checks outputType
   ↓
6. If BAR_CHART: prepareChartData() formats data
   ↓
7. <Bar> component renders the chart
   ↓
8. User can toggle to see underlying data table
```

### Chart Data Preparation

**For Bar Charts:**

```javascript
// Input data:
[
  { name: "John", sales: 1000, profit: 200 },
  { name: "Jane", sales: 1500, profit: 300 }
]

// Prepared chart data:
{
  labels: ["John", "Jane"],
  datasets: [
    {
      label: "sales",
      data: [1000, 1500],
      backgroundColor: "rgba(34, 197, 94, 0.8)"
    },
    {
      label: "profit",
      data: [200, 300],
      backgroundColor: "rgba(59, 130, 246, 0.8)"
    }
  ]
}
```

**For Pie Charts:**

```javascript
// Input data:
[
  { category: "Product A", total: 5000 },
  { category: "Product B", total: 3000 },
  { category: "Product C", total: 2000 }
]

// Prepared chart data:
{
  labels: ["Product A", "Product B", "Product C"],
  datasets: [{
    label: "total",
    data: [5000, 3000, 2000],
    backgroundColor: [
      "rgba(34, 197, 94, 0.8)",
      "rgba(59, 130, 246, 0.8)",
      "rgba(168, 85, 247, 0.8)"
    ]
  }]
}
```

## Visual Examples

### Before (Always Table)

```
┌─────────────────────────────────┐
│ Run #1                          │
├─────────────────────────────────┤
│ # │ NAME  │ AMOUNT             │
│ 1 │ John  │ 1000               │
│ 2 │ Jane  │ 1500               │
│ 3 │ Bob   │ 1200               │
└─────────────────────────────────┘
```

### After (Bar Chart)

```
┌─────────────────────────────────┐
│ Run #1                          │
├─────────────────────────────────┤
│                                 │
│     ┃█████ John                │
│     ┃███████ Jane              │
│     ┃██████ Bob                │
│                                 │
│ [Show Data Table (3 rows)]     │
└─────────────────────────────────┘
```

### After (Pie Chart)

```
┌─────────────────────────────────┐
│ Run #1                          │
├─────────────────────────────────┤
│                                 │
│         ╱──────╲                │
│       ╱ John    ╲               │
│      │   Jane    │   Legend    │
│       ╲   Bob   ╱               │
│         ╲──────╱                │
│                                 │
│ [Show Data Table (3 rows)]     │
└─────────────────────────────────┘
```

## Testing

To verify the fix:

1. **Create or Edit an Agent** with `outputType: 'BAR_CHART'`
2. **Run the Agent** (manually or via cron)
3. **Navigate to Reports** → Select the agent
4. **Verify**: The data should now display as a bar chart instead of a table

### Test Cases

| Scenario                             | Expected Result                              |
| ------------------------------------ | -------------------------------------------- |
| Agent with `outputType: 'TABLE'`     | Shows traditional table view                 |
| Agent with `outputType: 'BAR_CHART'` | Shows bar chart with collapsible table       |
| Agent with `outputType: 'PIE_CHART'` | Shows pie chart with collapsible table       |
| Data with no numeric columns         | Falls back to table with warning message     |
| Agent outputType changed mid-history | Each run displays with its stored outputType |

## Files Modified

- `/app/sara-agents/reports/[id]/page.tsx` (main changes)
  - Added Chart.js imports and registration
  - Added `prepareChartData()` function
  - Added `renderVisualization()` function
  - Refactored `renderTable()` function
  - Updated `WorksheetData` interface to include `outputType`
  - Updated `SaraAgentRun` interface to include `outputType`
  - Updated `processWorksheetData()` to extract `outputType` per run
  - Updated JSX rendering to use `renderVisualization()`

## Dependencies

The following packages were already installed (no additional installation needed):

- `chart.js` (v4.5.1)
- `react-chartjs-2` (v5.3.1)

## Future Enhancements

Possible improvements for the future:

1. **Custom Chart Configuration**: Allow users to choose which columns to use for labels/values
2. **More Chart Types**: Add line charts, area charts, scatter plots
3. **Chart Export**: Download charts as PNG/SVG
4. **Interactive Tooltips**: Add more detailed hover information
5. **Comparison Mode**: Overlay multiple runs on the same chart
6. **Trend Analysis**: Automatically detect and highlight trends across runs

## Related Documentation

- [SARA Agents README](./SARA_AGENTS_README.md)
- [SARA Agents Implementation Guide](./SARA_AGENTS_IMPLEMENTATION.md)
- [Chart.js Documentation](https://www.chartjs.org/docs/latest/)
- [React Chart.js 2 Documentation](https://react-chartjs-2.js.org/)

---

**Status**: ✅ **FIXED** - Charts now render correctly based on agent's `outputType` setting
