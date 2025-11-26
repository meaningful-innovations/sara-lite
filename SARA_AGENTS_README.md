# SARA Agents - Automations & Notifications

## Overview

SARA Agents is an automation module that allows users to:
- **Schedule queries** to run automatically (daily, weekly, monthly)
- **Store historical results** for each run
- **Receive email notifications** when runs complete
- **View and manage** agent history and results

---

## Features

### 1. Create Automation Agents
- Link to an existing saved query OR enter a custom query
- Choose a data source
- Set execution frequency (daily, weekly, monthly)
- Select output type (Table, Bar Chart, Pie Chart)
- Enable email notifications with custom recipient

### 2. Agent Management
- View all agents in a table
- Toggle agents on/off
- Edit agent settings
- Delete agents
- Run agents manually (for testing)

### 3. Run History
- View complete run history for each agent
- See row counts, timestamps, and status
- Inspect individual run results
- Visualize data based on output type

### 4. Email Notifications
- Automatic email on run completion
- Customizable recipient email
- Summary of results with link to view full details

---

## Getting Started

### 1. Database Migration

First, apply the database migration to create the required tables:

#### Option A: Using the migration script (recommended)

```bash
cd saralite
npx ts-node scripts/migrate-sara-agents.ts
```

#### Option B: Manual SQL execution

Connect to your CockroachDB database and run the SQL from:
`prisma/migrations/add_sara_agents.sql`

### 2. Access SARA Agents

Navigate to **SARA Agents** from the sidebar menu, or go to `/sara-agents`

### 3. Create Your First Agent

1. Click **"+ New Agent"**
2. Fill in the form:
   - **Name**: Give your agent a descriptive name
   - **Description**: (Optional) Add context about what this agent does
   - **Data Source**: Select which database/source to query
   - **Query**: Enter your question in natural language, or select a saved query
   - **Frequency**: Choose how often to run (Daily/Weekly/Monthly)
   - **Output Type**: Select Table, Bar Chart, or Pie Chart
   - **Notifications**: Toggle email notifications on/off
3. Click **"Create Agent"**

### 4. Test Your Agent

After creating an agent, you can:
- Click **"Run"** to execute it immediately (for testing)
- View the results in the **History** page
- Edit settings if needed

---

## Architecture

### Database Models

#### `SaraAgent`
Stores agent configuration:
- `id`, `userId` - Identity and ownership
- `name`, `description` - Display information
- `savedQueryId`, `queryText` - Query source
- `dataSourceId`, `dataSourceType` - Data source reference
- `frequency` - Execution schedule
- `outputType` - Result format (TABLE, BAR_CHART, PIE_CHART)
- `notifyOnRun`, `notifyEmail` - Notification settings
- `enabled` - On/off status
- `lastRunAt` - Timestamp of most recent run

#### `SaraAgentRun`
Stores individual run results:
- `id`, `agentId` - Identity and parent reference
- `ranAt` - Execution timestamp
- `rowCount` - Number of result rows
- `outputType` - Format used for this run
- `resultData` - JSON string of query results
- `resultMeta` - Additional metadata (SQL, columns, summary)
- `status` - "success" or "error"
- `errorMessage` - Error details if failed

### API Endpoints

#### `GET /api/sara-agents`
Returns all agents for the authenticated user with latest run info.

#### `POST /api/sara-agents`
Creates a new agent. Validates data source ownership and query access.

#### `PATCH /api/sara-agents`
Updates an existing agent. Only allows editing user's own agents.

#### `DELETE /api/sara-agents?id=<agentId>`
Deletes an agent and all its runs.

#### `POST /api/sara-agents/run-due`
Executes agents. Accepts optional `agentId` to run a specific agent, or runs all enabled agents if none specified.

Request body:
```json
{
  "agentId": "optional-agent-id"
}
```

#### `GET /api/sara-agents/[id]/runs`
Returns run history for a specific agent.

### Email Notifications

Email notifications are logged to the console in v1. To enable actual email delivery:

1. Edit `lib/email.ts`
2. Integrate with your email provider (SendGrid, AWS SES, Resend, etc.)
3. Set environment variables for API keys

Example with SendGrid:
```typescript
import sgMail from '@sendgrid/mail';
sgMail.setApiKey(process.env.SENDGRID_API_KEY);
await sgMail.send({
  to: options.to,
  from: process.env.FROM_EMAIL,
  subject: options.subject,
  text: options.text,
  html: options.html,
});
```

---

## Scheduling Agents (Production Setup)

The current implementation requires manual triggering or external scheduling. For production, set up a cron job or scheduled task:

### Option 1: System Cron (Linux/macOS)

```bash
# Edit crontab
crontab -e

# Add a job to run daily at 6 AM
0 6 * * * curl -X POST https://your-app.com/api/sara-agents/run-due \
  -H "Authorization: Bearer YOUR_API_TOKEN"
```

### Option 2: Cloud Scheduler (Vercel, AWS, etc.)

- **Vercel**: Use Vercel Cron Jobs
- **AWS**: Use EventBridge + Lambda
- **GCP**: Use Cloud Scheduler

Example Vercel `vercel.json`:
```json
{
  "crons": [{
    "path": "/api/sara-agents/run-due",
    "schedule": "0 6 * * *"
  }]
}
```

### Option 3: Background Worker (Recommended for large-scale)

Create a separate worker process that:
1. Checks agent schedules
2. Determines which agents are "due"
3. Executes them sequentially or in parallel
4. Handles errors and retries

---

## Usage Examples

### Example 1: Daily Donation Report

**Agent Configuration:**
- Name: "Daily Donations Summary"
- Query: "Show me all donations from yesterday"
- Frequency: Daily
- Output: Table
- Notifications: Enabled

**Result:** Every morning, receive an email with yesterday's donations.

### Example 2: Weekly Engagement Chart

**Agent Configuration:**
- Name: "Weekly User Engagement"
- Query: "Show user login counts by day for the last 7 days"
- Frequency: Weekly
- Output: Bar Chart
- Notifications: Enabled

**Result:** Every Monday, receive a bar chart showing user engagement trends.

### Example 3: Monthly KPI Report

**Agent Configuration:**
- Name: "Monthly KPI Dashboard"
- Query: "Show total revenue, active users, and conversion rate for this month"
- Frequency: Monthly
- Output: Table
- Notifications: Enabled to stakeholder emails

**Result:** First of every month, stakeholders receive KPI summary.

---

## Troubleshooting

### Agent fails to run
- Check data source connection status
- Verify query syntax is valid
- Review error message in run history
- Test query manually in Insights page

### Email notifications not received
- Confirm email address is correct
- Check email provider integration in `lib/email.ts`
- Review console logs for email sending errors
- Verify SMTP/API credentials

### Runs not showing in history
- Ensure agent is enabled
- Check that run-due endpoint is being triggered
- Verify no database connection issues
- Review server logs for errors

---

## Security Considerations

1. **Tenant Scoping**: All queries enforce `userId` filtering to prevent cross-user data access
2. **Data Source Validation**: Agents can only access data sources owned by the same user
3. **SQL Injection Protection**: Uses existing query engine with SQL validation and sanitization
4. **Rate Limiting**: Consider adding rate limits to run-due endpoint in production
5. **Authentication**: All endpoints require valid session/authentication

---

## Future Enhancements

Potential improvements for v2:
- [ ] More granular scheduling (specific times, custom cron expressions)
- [ ] Conditional execution (only run if data changes)
- [ ] Multi-recipient notifications
- [ ] Slack/Teams integration
- [ ] Run result comparisons (week-over-week, etc.)
- [ ] Export results to CSV/Excel
- [ ] Agent templates for common use cases
- [ ] Run cancellation for long-running queries
- [ ] Retry logic for failed runs
- [ ] Agent performance analytics

---

## Support

For questions or issues:
1. Review this documentation
2. Check the troubleshooting section
3. Review server logs for detailed error messages
4. Contact your development team

---

**Version:** 1.0.0  
**Last Updated:** November 2025

