# SARA Agents - AI-Powered Report Analysis

## Overview

The AI Analysis feature adds intelligent insights to SARA Agent reports by leveraging OpenAI's GPT-4 to analyze historical data and identify trends, patterns, and actionable recommendations.

---

## 🎯 Key Features

### **Automated Trend Analysis**

SARA analyzes your report data across multiple runs to identify:

- Upward and downward trends
- Percentage changes over time
- Growth patterns and trajectories

### **Pattern Recognition**

Identifies recurring patterns including:

- Seasonality and cyclical behavior
- Anomalies and outliers
- Correlations between metrics

### **Comparative Analysis**

Compares data across runs to highlight:

- Period-over-period changes
- Significant shifts in metrics
- Data quality issues

### **Actionable Insights**

Provides concrete recommendations:

- Business decisions based on data
- Areas requiring attention
- Opportunities for improvement

---

## 🖥️ User Interface

### **Analysis Card**

Located at the top of the worksheet page, featuring:

- **SARA Icon**: Visual indicator of AI capability
- **Description**: Explains what the analysis provides
- **"Analyze Report" Button**: Triggers the analysis
- **Results Section**: Expandable area showing insights

### **Visual Design**

```
┌────────────────────────────────────────────────┐
│ 🧊 AI-Powered Analysis                        │
│    Let SARA analyze your report data          │
│                         [Analyze Report] ──────┤
│                                                │
│ ┌─ Analysis Results ────────────────────────┐ │
│ │ ## Executive Summary                      │ │
│ │ Your data shows a 25% increase...         │ │
│ │                                            │ │
│ │ ## Trend Analysis                         │ │
│ │ ...                                        │ │
│ └────────────────────────────────────────────┘ │
└────────────────────────────────────────────────┘
```

### **States**

**1. Ready State:**

- Blue gradient background
- "Analyze Report" button active
- No results shown

**2. Loading State:**

- Spinning loader animation
- "Analyzing..." text
- Button disabled
- Message: "SARA is analyzing your report data..."

**3. Results State:**

- Analysis displayed in formatted sections
- Markdown rendering (headers, bold, lists)
- Close button to hide results
- Professional prose styling

---

## 📊 How It Works

### **Data Collection**

1. Fetches last 10 successful runs for the agent
2. Extracts query results from each run
3. Calculates statistics for numeric columns:
   - Sum, Average, Min, Max
4. Includes sample data rows for context

### **Analysis Process**

1. User clicks "Analyze Report"
2. Frontend sends request to `/api/sara-agents/analyze-report`
3. Backend prepares comprehensive data context:
   - Agent metadata (name, frequency, description)
   - Historical run data (chronological order)
   - Numeric summaries and statistics
   - Sample data from each run
4. OpenAI GPT-4 analyzes the data
5. Returns structured analysis in markdown format
6. Frontend renders the analysis with formatting

### **AI Prompt Structure**

**System Prompt:**

```
You are SARA (Strategic Analytics & Reporting Assistant),
an expert data analyst specializing in trend analysis,
pattern recognition, and business intelligence.

Focus on:
1. Trend Analysis
2. Pattern Recognition
3. Comparative Analysis
4. Key Metrics
5. Actionable Insights
6. Data Quality
```

**User Prompt:**

```
[Historical data context with runs and statistics]

Please analyze and provide:
1. Executive Summary
2. Trend Analysis
3. Key Metrics
4. Changes & Anomalies
5. Insights & Recommendations
```

---

## 📝 Analysis Output Format

### **1. Executive Summary**

2-3 sentence overview of key findings

```
Your donation data shows a 25% increase over the past 10 runs,
with average donation amounts rising from $1,200 to $1,500.
This represents strong growth momentum.
```

### **2. Trend Analysis**

Patterns observed over time

```
## Trend Analysis

- **Upward Trend**: Donations increased consistently across
  8 of 10 runs
- **Average Growth**: 3.2% per run
- **Peak Performance**: Run #8 with 156 rows and $234,500 total
```

### **3. Key Metrics**

Most important numbers highlighted

```
## Key Metrics

- **Total Donations**: $1.2M across all runs
- **Average per Run**: $120,000
- **Top Donor**: "John Smith Foundation" - $50,000
- **Row Count Growth**: From 89 to 134 rows (+50%)
```

### **4. Changes & Anomalies**

Significant shifts or unusual patterns

```
## Changes & Anomalies

- **Notable Spike**: Run #6 showed 40% increase (investigate cause)
- **Data Gap**: Run #4 had only 12 rows (potential issue)
- **Consistency**: Last 3 runs show stable performance
```

### **5. Insights & Recommendations**

Actionable advice

```
## Insights & Recommendations

1. **Capitalize on Growth**: Current upward trend presents
   opportunity for expanded outreach
2. **Investigate Spike**: Identify factors behind Run #6
   success and replicate
3. **Monitor Consistency**: Maintain current performance levels
4. **Data Quality**: Review Run #4 for potential data collection issues
```

---

## 🔧 Technical Details

### **API Endpoint**

```http
POST /api/sara-agents/analyze-report
Content-Type: application/json

{
  "agentId": "agent-id",
  "maxRuns": 10  // Optional, default 10
}
```

**Response:**

```json
{
  "success": true,
  "analysis": "# Executive Summary\n\n...",
  "runsAnalyzed": 10,
  "agentName": "Daily Donations",
  "dateRange": {
    "from": "2025-01-10T06:00:00Z",
    "to": "2025-01-20T06:00:00Z"
  }
}
```

### **Files Modified**

**New:**

- `app/api/sara-agents/analyze-report/route.ts` - Analysis endpoint

**Updated:**

- `app/sara-agents/reports/[id]/page.tsx` - Added UI and logic

### **Dependencies**

- OpenAI API (via `/lib/openai.ts`)
- GPT-4 Turbo Preview model
- Temperature: 0.3 (for consistent, factual analysis)
- Max tokens: 2000

### **Data Preparation**

The system intelligently prepares data:

1. **Metadata**: Agent info, frequency, run count
2. **Statistics**: Auto-calculates sum, avg, min, max for numeric columns
3. **Samples**: Includes first 5 rows from each run for context
4. **Chronological**: Orders runs oldest-to-newest for trend analysis
5. **Formatting**: Structures data in markdown for AI comprehension

---

## 💡 Use Cases

### **1. Sales Performance Tracking**

```
Agent: "Daily Sales Report"
Analysis Reveals:
- 15% week-over-week growth
- Best performing products
- Seasonal patterns
- Revenue projections
```

### **2. Donor Retention Analysis**

```
Agent: "Weekly Donor Activity"
Analysis Reveals:
- Retention rate trends
- At-risk donor segments
- Successful engagement patterns
- Campaign effectiveness
```

### **3. System Health Monitoring**

```
Agent: "Hourly System Metrics"
Analysis Reveals:
- Performance degradation indicators
- Resource usage patterns
- Anomaly detection
- Capacity planning needs
```

### **4. Marketing Campaign Results**

```
Agent: "Monthly Campaign Performance"
Analysis Reveals:
- Campaign ROI trends
- Channel effectiveness
- Conversion rate changes
- Budget optimization opportunities
```

---

## 🎨 UI/UX Features

### **Visual Hierarchy**

- Gradient background for AI section (stands out)
- Clear call-to-action button
- Professional result formatting
- Collapsible results (close button)

### **Loading Experience**

- Spinning animation during analysis
- Clear status message
- Disabled button prevents duplicate requests
- Smooth transitions

### **Markdown Rendering**

Supports:

- Headers (H1, H2, H3)
- Bold text (**text**)
- Lists (- item)
- Paragraphs with proper spacing

### **Responsive Design**

- Works on all screen sizes
- Mobile-friendly button placement
- Readable text at all viewports

---

## 🔒 Security & Performance

### **Authentication**

- Requires valid user session
- Verifies agent ownership
- Enforces tenant isolation

### **Rate Limiting Considerations**

- Analysis is on-demand (not automatic)
- Limited to authenticated users
- Consider implementing rate limits for production

### **Cost Management**

- Uses GPT-4 Turbo (cost-effective)
- Limited to 2000 tokens output
- Analyzes max 10 runs by default (configurable)
- Temperature 0.3 reduces variability

### **Error Handling**

- Graceful failure with user-friendly messages
- Logs errors for debugging
- Doesn't break page on analysis failure
- Toast notifications for user feedback

---

## 📈 Best Practices

### **For Users**

1. **Run Regularly**: More historical data = better analysis
2. **Review Periodically**: Check analysis after significant events
3. **Act on Insights**: Use recommendations for decision-making
4. **Compare Reports**: Analyze different agents to spot patterns

### **For Administrators**

1. **Monitor API Usage**: Track OpenAI costs
2. **Set Limits**: Consider max runs per analysis
3. **Cache Results**: Store analyses to reduce API calls
4. **Provide Context**: Ensure agents have good descriptions

---

## 🚀 Future Enhancements

Potential improvements:

- [ ] **Schedule Analysis**: Auto-analyze on specific runs
- [ ] **Email Reports**: Send analysis via email notifications
- [ ] **Comparison Mode**: Compare two time periods
- [ ] **Export Analysis**: Download as PDF/Word
- [ ] **Custom Prompts**: Let users customize analysis focus
- [ ] **Historical Tracking**: Save analyses for comparison
- [ ] **Visualization**: Add charts to illustrate trends
- [ ] **Multi-Agent Analysis**: Compare across multiple agents
- [ ] **Predictive Analytics**: Forecast future trends
- [ ] **Alert System**: Notify on anomalies detected
- [ ] **Natural Language Queries**: Ask follow-up questions
- [ ] **Different AI Models**: Support Claude, Gemini, etc.

---

## 🎯 Benefits

### **For Business Users**

✅ **Save Time**: Instant insights vs. manual analysis  
✅ **Spot Trends**: AI identifies patterns humans might miss  
✅ **Data-Driven Decisions**: Concrete recommendations based on facts  
✅ **Accessible**: No data science expertise required

### **For Data Teams**

✅ **Automated Reporting**: Reduce manual analysis workload  
✅ **Consistent Quality**: AI provides structured analysis every time  
✅ **Scalable**: Analyze multiple reports without additional effort  
✅ **Audit Trail**: Analysis stored with timestamps

### **For Organizations**

✅ **Better ROI**: Maximize value from automated data collection  
✅ **Proactive Management**: Identify issues before they escalate  
✅ **Strategic Planning**: Trend data informs long-term decisions  
✅ **Competitive Advantage**: Faster insights than manual processes

---

## 📚 Example Analysis

### **Input Data**

```
Agent: "Daily Donations Report"
Runs: 10 (last 10 days)
Rows per run: 85-145
Columns: donor_name, amount, date, category
```

### **Output Analysis**

```markdown
# Executive Summary

Your donation data demonstrates consistent growth with a 28%
increase in total donations over the past 10 days. Daily averages
rose from $8,500 to $11,200, with particularly strong performance
in the "Major Gifts" category.

## Trend Analysis

**Overall Trajectory**: Strong upward trend across all metrics

- Total donations increased from $7,225 (Day 1) to $12,840 (Day 10)
- Average donation size grew 15% ($85 → $98)
- Donor count expanded from 85 to 131 unique donors (+54%)

**Category Performance**:

- Major Gifts: +45% (highest growth)
- Monthly Recurring: Stable at ~$2,000/day
- One-time Donations: +22%

**Momentum**: Last 3 days show accelerating growth rate

## Key Metrics

- **Total Revenue (10 days)**: $98,450
- **Average Daily**: $9,845
- **Largest Single Donation**: $5,000 (Day 7, "Smith Foundation")
- **Donor Retention**: 67% of Day 1 donors gave again
- **Peak Day**: Day 10 with $12,840 and 131 donors

## Changes & Anomalies

**Significant Events**:

1. **Day 7 Spike**: 38% increase driven by major gift campaign
   launch (replicable strategy)
2. **Weekend Dip**: Days 6-7 showed 12% decrease (expected pattern)
3. **Recovery**: Strong bounce-back on Day 8 (+31%)

**Data Quality**: All runs complete, no missing data detected

## Insights & Recommendations

**Immediate Actions**:

1. **Scale Success**: Day 7 major gift strategy should be
   replicated monthly
2. **Weekend Strategy**: Implement targeted weekend campaigns
   to counter natural dip
3. **Donor Engagement**: 67% retention is strong—create
   stewardship program for recurring gifts

**Strategic Opportunities**:

1. **Growth Projection**: Current trajectory suggests $150,000+
   monthly potential
2. **Major Gifts Focus**: This category drives growth—allocate
   more resources
3. **Data Utilization**: Strong data quality enables predictive
   modeling

**Risk Mitigation**:

1. **Sustainability**: Ensure growth rate is sustainable without
   donor fatigue
2. **Diversification**: 70% revenue from top 10% of donors—
   broaden base
```

---

## 📞 Support

**Having issues with AI Analysis?**

1. Check OpenAI API key is configured
2. Verify agent has successful runs
3. Review console logs for errors
4. Ensure sufficient OpenAI credits

**Common Issues:**

- "Analysis failed" → Check API key and credits
- "No data to analyze" → Run agent first
- Slow response → Normal for GPT-4 (15-30 seconds)

---

**Version:** 1.0.0  
**Last Updated:** November 2025  
**Related Documentation:** `SARA_AGENTS_README.md`, `SARA_AGENTS_REPORTS.md`
