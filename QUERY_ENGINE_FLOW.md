# 🤖 Query Engine Flow - Updated

## Output Type Routing

The query engine now intelligently routes queries based on the selected output type:

```
User Query + Output Type Selection
         ↓
┌────────────────────────┐
│ Check Data Source Type │
└──────────┬─────────────┘
           │
    ┌──────┴──────┐
    │             │
  [CSV]       [DATABASE]
    │             │
    ↓             ↓
```

---

## 📊 CSV Query Flow (NEW)

### 1. Natural Language Output → **RAG Pipeline**

```
User selects: "Natural Language"
Query: "What are the top spending patterns?"
         ↓
┌─────────────────────────────────────────┐
│ executeCSVQueryWithRAG()                │
├─────────────────────────────────────────┤
│ Step 1: Semantic Search (Pinecone)     │
│  → searchRelevantTables(query, dsId, 3)│
│  → Finds: donation_amount, donor_tier  │
│                                         │
│ Step 2: Build Context                  │
│  → Dataset name & row count            │
│  → All column names                    │
│  → Relevant column samples             │
│  → First 10 values per column          │
│                                         │
│ Step 3: OpenAI Analysis                │
│  → Model: gpt-4o-mini                  │
│  → Prompt: "Answer about the dataset"  │
│  → Context: Schema + samples + query   │
│  → Response: Natural language insights │
│                                         │
│ Step 4: Return Result                  │
│  → summary: AI-generated answer        │
│  → data: First 20 rows (for reference) │
│  → No SQL, no filtering                │
└─────────────────────────────────────────┘
```

**Example Output:**

```
Summary: "Based on the dataset, the top spending patterns show
that Major donors contribute an average of $8,750, with the
highest single donation being $15,000 from the Northeast region.
Monthly recurring donations average $237 across 150 donors..."

Data: [First 20 rows for reference]
```

---

### 2. Table/Bar/Pie Output → **Smart Pattern Matching**

```
User selects: "Table" or "Bar Chart" or "Pie Chart"
Query: "show me top 10 donors by donation amount"
         ↓
┌─────────────────────────────────────────┐
│ executeCSVQuery()                       │
├─────────────────────────────────────────┤
│ Pattern Matching (Sequential):         │
│                                         │
│ 1. Meta Questions?                     │
│    "what columns", "describe"          │
│    → Returns schema info               │
│                                         │
│ 2. Show All?                           │
│    "show all records"                  │
│    → Returns first 100 rows            │
│                                         │
│ 3. Top N Records?                      │
│    "top 10", "first 5"                 │
│    → Returns first N rows              │
│                                         │
│ 4. Count Queries?                      │
│    "how many"                          │
│    → Returns count                     │
│                                         │
│ 5. Sorting Queries? ← MATCHES HERE    │
│    "top 10 donors"                     │
│    → Finds "donation" column           │
│    → Sorts descending                  │
│    → Returns top 10                    │
│                                         │
│ 6. Keyword Search                      │
│    Fallback: search all text           │
└─────────────────────────────────────────┘
```

**Example Output:**

```
Summary: "Here are the top 10 records sorted by
donation_amount (highest to lowest)."

Data: [10 sorted rows with all columns]
SQL: null (CSV doesn't use SQL)
```

---

## 🗄️ Database Query Flow (PostgreSQL/MySQL)

### All Output Types → **NL→SQL Pipeline**

```
User Query (any output type)
         ↓
┌─────────────────────────────────────────┐
│ executeQuery() - Database Path          │
├─────────────────────────────────────────┤
│ Step 1: Decrypt Connection String      │
│                                         │
│ Step 2: Semantic Search (Pinecone)     │
│  → Find relevant tables/columns         │
│                                         │
│ Step 3: Build Schema Context           │
│  → Table names, columns, types          │
│  → Sample values per column             │
│                                         │
│ Step 4: Get Conversation History       │
│  → Last 5 messages for context          │
│                                         │
│ Step 5: Generate SQL (OpenAI)          │
│  → Model: gpt-4o-mini                  │
│  → Input: Query + Schema + History     │
│  → Output: SELECT statement             │
│                                         │
│ Step 6: Validate SQL                   │
│  → Must start with SELECT               │
│                                         │
│ Step 7: Execute SQL                    │
│  → Run on PostgreSQL or MySQL           │
│                                         │
│ Step 8: Generate Summary (OpenAI)      │
│  → Natural language explanation         │
│                                         │
│ Step 9: Format for Output Type         │
│  → Natural Language: Just summary       │
│  → Table: Full data table               │
│  → Bar/Pie: formatForVisualization()   │
└─────────────────────────────────────────┘
```

---

## 🔑 Key Differences

| Feature              | CSV Natural Language     | CSV Table/Bar/Pie | Database (All)  |
| -------------------- | ------------------------ | ----------------- | --------------- |
| **Uses Pinecone**    | ✅ Yes                   | ❌ No             | ✅ Yes          |
| **Uses OpenAI**      | ✅ Yes (RAG)             | ❌ No             | ✅ Yes (NL→SQL) |
| **Generates SQL**    | ❌ No                    | ❌ No             | ✅ Yes          |
| **Pattern Matching** | ❌ No                    | ✅ Yes            | ❌ No           |
| **Response Type**    | Analytical insights      | Structured data   | Both            |
| **Best For**         | "Why?", "What patterns?" | "Show me top 10"  | Complex queries |

---

## 📝 Example Queries

### Natural Language Output

**CSV:**

```
Query: "What trends do you see in donor behavior?"
→ Uses RAG: Pinecone finds relevant columns + OpenAI analyzes
→ Returns: "Major donors show 65% retention rate, with peak
   giving in Q4. Monthly donors average $250..."
```

**Database:**

```
Query: "Analyze donation patterns by region"
→ Generates SQL: SELECT region, AVG(amount), COUNT(*) ...
→ Returns: Natural language summary of SQL results
```

### Table Output

**CSV:**

```
Query: "Show me top 10 donors by amount"
→ Pattern match: Finds "donation_amount" column
→ Sorts descending, returns 10 rows
→ No AI needed
```

**Database:**

```
Query: "Top 10 donors"
→ Generates SQL: SELECT * FROM donors ORDER BY amount DESC LIMIT 10
→ Executes SQL
→ Returns table
```

---

## 🚀 Benefits

1. **Natural Language** - True AI analysis with insights
2. **Fast Table/Chart** - No API calls for simple CSV queries
3. **Database Flexibility** - Always uses SQL for accuracy
4. **Cost Efficient** - Only calls OpenAI when needed
5. **RAG Quality** - Semantic search finds relevant columns

---

## 🔄 Vectorization

CSV schemas are automatically vectorized to Pinecone when uploaded:

- Table name = CSV filename
- Columns = CSV headers
- Sample values = First 10 rows
- Stored with `dataSourceId` for filtering

This enables semantic search like:

- "donation" finds → donation_amount, donation_date, donation_type
- "money" finds → donation_amount
- "when" finds → donation_date, created_at
