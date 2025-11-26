# Column Filtering Feature - SARA Insights

## Overview

The SARA Insights page now supports **instant column filtering**, allowing users to show/hide columns in their query results without re-running the query.

## Features

### ✅ Post-Query Column Selection
- Users can select which columns to display after viewing the initial results
- No need to re-run queries - filtering is instantaneous
- Column selections persist during the same session

### ✅ User-Friendly UI
- **Column Selector Dropdown** - Clean, accessible interface
- **Bulk Actions** - "Select All" and "Clear" buttons
- **Visual Feedback** - Shows column count and selection order
- **Smart Constraints** - Prevents hiding all columns (at least one must be visible)

### ✅ Responsive Design
- Works with light and dark themes
- Dropdown closes when clicking outside
- Keyboard accessible
- Mobile-friendly

## How It Works

### User Flow

```
1. User asks: "Show me donations from this week"
   ↓
2. SARA returns query results with all columns:
   [Account Id, Gift Amount, Gift Date, Designation, Gift Type, etc.]
   ↓
3. User sees column summary: "100 rows × 8 columns"
   ↓
4. User clicks "Columns (8/8)" button
   ↓
5. Dropdown shows all available columns with checkboxes
   ↓
6. User unchecks "Gift Type" and "Designation"
   ↓
7. Table instantly updates to show only 6 selected columns
   ↓
8. Column summary updates: "100 rows × 6 columns"
```

### UI Components

#### **Column Selector Button**
```
┌────────────────────────────┐
│ ⊞  Columns (6/8)  ▼       │
└────────────────────────────┘
```

#### **Column Selector Dropdown**
```
┌─────────────────────────────────┐
│ Select Columns      All | Clear │
├─────────────────────────────────┤
│ ☑ Account Id              1     │
│ ☑ Gift Amount             2     │
│ ☑ Gift Date               3     │
│ ☐ Gift Type                     │
│ ☑ Payment Method          4     │
│ ☐ Designation                   │
│ ☑ Donor Name              5     │
│ ☑ Gift Id                 6     │
├─────────────────────────────────┤
│ 6 of 8 columns selected         │
└─────────────────────────────────┘
```

#### **Table Header Bar**
```
┌──────────────────────────────────────────┐
│ 100 rows × 6 columns    [Columns (6/8)] │
└──────────────────────────────────────────┘
```

## Technical Implementation

### Files Modified/Created

1. **`/app/Components/ColumnSelector.tsx`** (NEW)
   - Reusable column selector component
   - Dropdown UI with checkboxes
   - Bulk selection actions
   - Click-outside-to-close functionality

2. **`/app/new-insight/page.tsx`** (MODIFIED)
   - Added column selection state management
   - Integrated `ColumnSelector` component
   - Updated table rendering to use visible columns only
   - Added column summary display

### Key Components

#### **ColumnSelector Component**

```typescript
interface ColumnSelectorProps {
  availableColumns: string[];      // All columns from query
  visibleColumns: string[];        // Currently visible columns
  onColumnsChange: (cols: string[]) => void;  // Callback for changes
  formatColumnName?: (col: string) => string; // Optional formatter
}
```

**Features:**
- Checkbox list of all available columns
- "Select All" / "Clear" quick actions
- Prevents clearing all columns (minimum 1 required)
- Shows selection order with numbers
- Displays count of selected columns

#### **State Management**

```typescript
// Track user's column selection (null = show all)
const [selectedColumns, setSelectedColumns] = useState<string[] | null>(null);

// Derived visible columns (uses selection or defaults to all)
const visibleColumns = useMemo(() => {
  if (selectedColumns !== null && selectedColumns.length > 0) {
    return selectedColumns.filter(col => allColumns.includes(col));
  }
  return allColumns;
}, [selectedColumns, allColumns]);
```

**Why this approach?**
- Avoids cascading render issues
- Automatically resets to "all columns" for new queries
- Preserves user selection within same result set
- Filters out removed columns if schema changes

#### **Table Rendering**

```typescript
// Before: Rendered all columns
{allColumns.map(col => <th>{col}</th>)}

// After: Renders only visible columns
{visibleColumns.map(col => <th>{col}</th>)}
```

## User Benefits

### 🎯 **Focus on Relevant Data**
Users can hide columns they don't need, reducing visual clutter and making it easier to focus on important information.

**Example:**
```
Query: "Show me all donations"
Returns: 15 columns

User hides:
- Internal IDs
- System timestamps
- Technical fields

Result: Clean view with only 5 relevant columns
```

### ⚡ **Instant Filtering**
No need to re-run queries or modify SQL. Column filtering happens instantly on the client-side.

**Performance:**
- No network requests
- No database queries
- Instant UI update
- Works with large datasets

### 🔄 **Non-Destructive**
All data remains available. Users can show hidden columns at any time without losing information.

### 📊 **Better Data Exploration**
Users can iteratively explore data by showing/hiding columns to understand relationships and patterns.

## Use Cases

### 1. **Simplified Reporting**
```
User: "Show me all customer data"
SARA returns: 20 columns including technical fields

User hides: customer_uuid, created_timestamp, last_modified, version
User sees: Clean report with customer name, email, phone, address
```

### 2. **Focus on Key Metrics**
```
User: "Analyze donation performance"
SARA returns: Detailed breakdown with 12 columns

User shows only: Donor Name, Gift Amount, Gift Date
User gets: Focused view of key metrics
```

### 3. **Compare Specific Fields**
```
User: "Show me sales data"
SARA returns: Product, Price, Cost, Margin, Tax, Shipping, Total

User shows only: Product, Price, Total
User compares: Side-by-side comparison without distraction
```

### 4. **Progressive Disclosure**
```
Initial view: Show 3-4 most important columns
User expands: Reveal additional details as needed
Final view: Full dataset when deep-diving
```

## Keyboard Shortcuts (Future Enhancement)

Planned keyboard shortcuts for power users:
- `Ctrl/Cmd + K` - Open column selector
- `Ctrl/Cmd + A` - Select all columns
- `Ctrl/Cmd + Shift + A` - Clear all (keep 1)
- `Escape` - Close column selector
- `Space` - Toggle focused column

## Mobile Experience

The column selector is fully responsive:
- **Touch-friendly** checkboxes and buttons
- **Scrollable** dropdown for many columns
- **Adaptive width** for small screens
- **Close on outside tap** for easy dismissal

## Accessibility

### WCAG Compliance
- ✅ **Keyboard navigation** - All actions accessible via keyboard
- ✅ **Screen reader support** - Proper ARIA labels
- ✅ **Focus indicators** - Clear visual focus states
- ✅ **Color contrast** - Meets WCAG AA standards
- ✅ **Semantic HTML** - Proper use of `<label>`, `<input>`, etc.

### Features
- Disabled state for last remaining column
- Title attributes for truncated text
- Clear button labels and icons
- Focus trap in dropdown

## Limitations & Constraints

### 1. **Minimum One Column**
Users cannot uncheck the last column. At least one column must be visible.

**Reason:** A table with no columns is not useful and would confuse users.

### 2. **No Column Reordering (Yet)**
Columns are displayed in the order they appear in the query results.

**Future:** Drag-and-drop column reordering

### 3. **Session-Based Persistence**
Column selections reset when navigating away from the page.

**Future:** Save preferences to user settings or localStorage

### 4. **No Column-Specific Actions (Yet)**
Cannot sort, filter, or perform actions on individual columns.

**Future:** Right-click context menu for column operations

## Future Enhancements

### Phase 2: Advanced Features
- [ ] **Column Reordering** - Drag-and-drop to rearrange columns
- [ ] **Column Sorting** - Click column header to sort
- [ ] **Column Filtering** - Search/filter within column values
- [ ] **Column Pinning** - Pin important columns to left
- [ ] **Column Width Adjustment** - Resize columns
- [ ] **Column Presets** - Save and load column configurations

### Phase 3: Smart Suggestions
- [ ] **Auto-hide technical columns** - Suggest hiding IDs, timestamps
- [ ] **Suggested column sets** - "Show only names and amounts"
- [ ] **Context-aware defaults** - Different defaults per query type
- [ ] **Learn from usage** - Remember user preferences

### Phase 4: Export Options
- [ ] **Export visible columns only** - CSV/Excel with selected columns
- [ ] **Share column configuration** - Share link with column selection
- [ ] **Copy formatted data** - Copy table with visible columns

## Troubleshooting

### Issue: Column selector doesn't appear

**Cause:** No data or empty result set
**Solution:** Column selector only appears when there's data to display

### Issue: Cannot uncheck a column

**Cause:** Trying to uncheck the last visible column
**Solution:** At least one column must remain visible. Select another column first.

### Issue: Column selection resets

**Cause:** New query executed or page refreshed
**Solution:** Column selection is intentionally reset for new queries to show all data initially

### Issue: Hidden column reappears

**Cause:** New query returned different columns
**Solution:** The system only hides columns that exist. If a new query has different columns, selection is reset.

## Developer Guide

### Adding Column Selector to Other Pages

To add column filtering to other table views:

1. **Import the component:**
```typescript
import ColumnSelector from "../Components/ColumnSelector";
```

2. **Add state management:**
```typescript
const [selectedColumns, setSelectedColumns] = useState<string[] | null>(null);

const visibleColumns = useMemo(() => {
  if (selectedColumns !== null) {
    return selectedColumns.filter(col => allColumns.includes(col));
  }
  return allColumns;
}, [selectedColumns, allColumns]);
```

3. **Add the UI:**
```tsx
<ColumnSelector
  availableColumns={allColumns}
  visibleColumns={visibleColumns}
  onColumnsChange={setSelectedColumns}
  formatColumnName={formatColumnName} // optional
/>
```

4. **Update table rendering:**
```tsx
{/* Replace allColumns with visibleColumns */}
{visibleColumns.map(col => <th key={col}>{col}</th>)}
```

### Customizing the Selector

The `ColumnSelector` component accepts optional props:

```typescript
<ColumnSelector
  availableColumns={columns}
  visibleColumns={visible}
  onColumnsChange={handleChange}
  formatColumnName={(col) => col.toUpperCase()} // Custom formatting
/>
```

## Related Documentation

- [SARA Insights Overview](./README.md)
- [Table Pagination](./PAGINATION.md)
- [Data Visualization](./VISUALIZATION.md)

---

**Status:** ✅ **IMPLEMENTED** - Column filtering is now live!

**Version:** 1.0.0  
**Last Updated:** November 25, 2025  
**Component:** SARA Insights (`/new-insight`)

