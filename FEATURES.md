# SARA - Comprehensive Feature Documentation

## Overview

SARA (Strategic Analytics & Reporting Assistant) is an AI-powered data analytics platform that enables users to query their databases using natural language, create interactive dashboards, automate report generation, and share insights with stakeholders. Built with Next.js, TypeScript, and OpenAI's GPT-4, SARA provides an intuitive interface for data exploration and business intelligence.

---

## Core Features

### 1. Natural Language Query Interface (ASK SARA)

#### 1.1 Conversational Query Processing

- **Natural Language Understanding**: Users can ask questions in plain English without knowing SQL
- **Multi-Database Support**: Works with PostgreSQL, MySQL, SQL Server, and other SQL databases
- **Streaming Responses**: Real-time token streaming for faster perceived response times
- **Context-Aware**: Maintains conversation context across multiple queries
- **Query History**: Automatically saves all queries and responses for future reference

#### 1.2 Date/Time Intelligence

- **Temporal Reference Recognition**: Understands natural language date references
  - "this week", "last month", "today", "yesterday"
  - "year to date", "last 30 days", "this quarter"
  - "last year", "this year", "month to date"
- **Automatic Date Calculation**: Pre-calculates date ranges and injects them into SQL queries
- **Configurable Week Settings**: Week starts on Monday (configurable for future)
- **Timezone Awareness**: Handles timezone conversions correctly
- **Smart SQL Generation**: Generates database-specific date filter syntax

#### 1.3 Column Browser & Selection

- **Interactive Column Browser**: Horizontally scrollable component above query input
- **Visual Column Selection**: Click-to-add columns to queries with "Include Columns:" prefix
- **Column Toggling**: Click multiple times to toggle column inclusion
- **Table Filtering**: Filter columns by table name
- **Search Functionality**: Search for columns by name
- **Calculated Fields**: Pre-defined calculated fields (Average Amount, Count, Total Amount, Year)
- **Auto & All Columns**: Quick buttons to let AI decide or include all columns
- **Collapsible Interface**: Show/hide column browser to save space
- **Loading States**: Proper loading indicators when fetching schema

#### 1.4 Post-Query Column Filtering

- **Instant Column Filtering**: Show/hide columns after query execution without re-running
- **Column Selector Component**: Dropdown interface with checkboxes
- **Bulk Actions**: "Select All" and "Clear" buttons
- **Visual Feedback**: Shows column count and selection status
- **Smart Constraints**: Prevents hiding all columns (minimum one required)
- **Preserved on Dashboard**: Column selections persist when dragging to dashboard

#### 1.5 Output Type Selection

- **Multiple Visualization Types**: Choose from Text, Table, Bar Chart, or Pie Chart
- **Dynamic Rendering**: Results automatically render in selected format
- **Toggle Between Types**: Switch visualization types without re-running query
- **Chart Auto-Configuration**: Automatically detects best columns for charts

#### 1.6 Query Results Management

- **Conversation History**: View all past queries and responses
- **Saved Queries**: Star/favorite important queries for quick access
- **Export to Excel**: Download query results as Excel files (.xlsx)
- **Table Pagination**: Collapsible tables showing 10 rows by default, expandable to show all
- **Column Reordering**: Drag-and-drop to reorder columns in tables
- **Column Sorting**: Click column headers to sort ascending/descending
- **State Persistence**: Column order and sort state saved when dragging to dashboard

---

### 2. Data Source Management

#### 2.1 Connection Support

- **Multiple Database Types**:
  - PostgreSQL
  - MySQL/MariaDB
  - SQL Server
  - Blackbaud SKY API
  - Google Sheets
  - CSV Upload
- **Secure Credentials**: Encrypted storage of database credentials
- **Connection Testing**: Validate connections before saving
- **Table Selection**: Choose which tables to include in queries
- **Primary Table Configuration**: Set primary table for better query context

#### 2.2 Schema Management

- **Automatic Schema Discovery**: Automatically detects tables and columns
- **Schema Visualization**: View database structure in sidebar
- **Real-time Updates**: Schema refreshes when data source changes
- **Table Expansion**: Expand/collapse tables to view columns
- **Column Type Display**: Shows data types for each column

#### 2.3 Data Source Operations

- **Create**: Add new data sources with connection details
- **Edit**: Update connection settings and table selections
- **Delete**: Remove data sources (with confirmation)
- **List View**: Grid layout showing all connected sources
- **Status Indicators**: Visual feedback for connection status

---

### 3. Interactive Dashboards

#### 3.1 Dashboard Creation

- **Drag-and-Drop Interface**: Drag query results onto dashboard canvas
- **Grid Layout**: 12-column responsive grid system
- **Resizable Widgets**: Resize widgets by dragging corners/edges
- **Multiple Widgets**: Add unlimited widgets to dashboards
- **Widget Types**: Support for tables, bar charts, and pie charts
- **Custom Titles**: Set custom titles for each widget
- **Notes**: Add notes to widgets for context

#### 3.2 Widget Management

- **Column Visibility**: Select which columns to display in table widgets
- **Column Reordering**: Drag columns to reorder within tables
- **Column Sorting**: Click headers to sort table data
- **State Persistence**: Column order and sort state saved per widget
- **Visualization Toggle**: Switch between table and chart views
- **Widget Resizing**: Adjust widget size with visual resize handles

#### 3.3 Dashboard Operations

- **Save Dashboards**: Save dashboard configurations with custom titles
- **Edit Dashboards**: Load and modify existing dashboards
- **Delete Dashboards**: Remove dashboards with confirmation
- **View All Dashboards**: Browse all saved dashboards
- **Dashboard Tabs**: Switch between "Create" and "Saved" views

#### 3.4 Dashboard Sharing

- **Encrypted Share Links**: Generate secure, view-only share links
- **Public Access**: Share dashboards without requiring login
- **Share Modal**: User-friendly interface for copying share links
- **One-Click Copy**: Copy share link to clipboard
- **View-Only Mode**: Shared dashboards are read-only
- **Token-Based Security**: Unique tokens for each shared dashboard

---

### 4. SARA Agents (Automation & Notifications)

#### 4.1 Agent Creation

- **Automated Query Execution**: Schedule queries to run automatically
- **Frequency Options**: Daily, weekly, or monthly execution
- **Query Sources**: Link to saved queries or enter custom queries
- **Data Source Selection**: Choose which data source to query
- **Output Type Configuration**: Set output as Table, Bar Chart, or Pie Chart
- **Email Notifications**: Optional email alerts on completion
- **Custom Recipients**: Specify email addresses for notifications

#### 4.2 Agent Management

- **Agent List View**: Table showing all agents with status
- **Enable/Disable Toggle**: Turn agents on/off without deleting
- **Edit Agents**: Modify agent settings and configurations
- **Delete Agents**: Remove agents with confirmation
- **Manual Execution**: Run agents on-demand for testing
- **Run History**: View complete execution history per agent

#### 4.3 Reports & Worksheets

- **Dedicated Reports Section**: Separate section for viewing agent results
- **Per-Agent Worksheets**: One worksheet per agent showing all runs
- **Timestamp Headers**: Each run displayed with timestamp
- **Multiple View Modes**:
  - Stacked view (all runs in one scrollable page)
  - Timeline view (tabbed interface)
- **Visualization Support**: Tables, bar charts, and pie charts
- **Collapsible Tables**: Show 10 rows by default, expandable
- **Export to Excel**: Export individual runs to Excel files
- **Export All**: Export entire worksheet as CSV

#### 4.4 AI-Powered Report Analysis

- **SARA Assistant**: Built-in chatbot for report analysis
- **Streaming Analysis**: Real-time streaming of analysis results
- **Comprehensive Analysis**:
  - Executive summaries
  - Trend analysis
  - Key metrics identification
  - Anomaly detection
  - Actionable recommendations
- **Follow-Up Questions**: Ask follow-up questions about reports
- **Conversation History**: Maintains context across questions
- **Data-Aware Responses**: AI has access to full report data
- **Collapsible Interface**: Expand/collapse chatbot to focus on reports

#### 4.5 Background Execution

- **Cron Job Integration**: Automated execution via Vercel Cron Jobs
- **Scheduled Runs**: Agents run automatically based on frequency
- **Error Handling**: Failed runs logged with error messages
- **Status Tracking**: Success/error status for each run
- **Email Notifications**: Automatic emails on completion (if enabled)

---

### 5. Data Visualization

#### 5.1 Chart Types

- **Bar Charts**: Horizontal bar charts for comparing values
- **Pie Charts**: Circular charts for showing proportions
- **Tables**: Sortable, filterable data tables
- **Text Summaries**: Natural language summaries of results

#### 5.2 Chart Features

- **Auto-Configuration**: Automatically selects best columns for charts
- **Color Schemes**: Modern, accessible color palettes
- **Responsive Design**: Charts adapt to container size
- **No Hover Effects**: Clean, static visualizations
- **Data Labels**: Clear labels and legends
- **Export Support**: Charts included in Excel exports

#### 5.3 Table Features

- **Pagination**: Show 10 rows by default, expand to show all
- **Column Sorting**: Click headers to sort ascending/descending
- **Column Reordering**: Drag-and-drop column reordering
- **Column Filtering**: Show/hide columns dynamically
- **Responsive Design**: Tables adapt to screen size
- **Compact Display**: Optimized spacing for better readability

---

### 6. User Interface & Experience

#### 6.1 Layout & Navigation

- **Collapsible Sidebar**: Expandable/collapsible navigation sidebar
- **Resizable Sections**: ASK SARA section resizable when both sections open
- **Three-Panel Layout**: ASK SARA, Dashboard, and Schema Details
- **Minimum Width Constraints**: Prevents sections from becoming too narrow
- **Smooth Transitions**: Animated transitions for better UX
- **Responsive Design**: Works on desktop and mobile devices

#### 6.2 Theme & Styling

- **Dark Theme**: Modern dark theme throughout
- **Consistent Design Language**: Unified color scheme and typography
- **Accessible Colors**: WCAG-compliant color contrast
- **Clean Interface**: Minimal, focused design
- **Visual Feedback**: Hover states and transitions

#### 6.3 Quick Actions

- **Home Page Quick Actions**:
  - "Ask SARA" button
  - "SARA Agents" button
- **Consistent Styling**: Matching button designs
- **Easy Navigation**: Quick access to main features

---

### 7. Advanced Features

#### 7.1 SQL Generation Intelligence

- **Smart Query Generation**: AI generates optimized SQL queries
- **Schema Awareness**: Uses database schema for accurate queries
- **Error Handling**: Catches and retries on SQL errors
- **Database-Specific Syntax**: Generates correct syntax for each database type
- **Aggregate Query Support**: Handles GROUP BY, HAVING, and aggregate functions
- **Subquery Optimization**: Avoids problematic subquery patterns
- **Column Selection**: Respects user-specified columns when provided

#### 7.2 Data Privacy & Security

- **User Isolation**: Multi-tenant architecture with user-based data isolation
- **Secure Credentials**: Encrypted storage of database credentials
- **SQL Injection Protection**: Validated and sanitized SQL queries
- **Authentication Required**: All endpoints require valid session
- **Data Source Ownership**: Users can only access their own data sources

#### 7.3 Performance Optimizations

- **Streaming Responses**: Server-Sent Events for real-time updates
- **Query Caching**: Caches query results for faster retrieval
- **Lazy Loading**: Components load on demand
- **Optimized Rendering**: Efficient React rendering patterns
- **Database Connection Pooling**: Efficient database connections

#### 7.4 Export & Sharing

- **Excel Export**: Export query results and reports to Excel
- **CSV Export**: Export worksheets as CSV files
- **Share Links**: Generate encrypted share links for dashboards
- **View-Only Access**: Shared dashboards are read-only
- **One-Click Copy**: Easy link copying to clipboard

---

## Technical Architecture

### Technology Stack

- **Frontend**: Next.js 15, React, TypeScript
- **Backend**: Next.js API Routes, Prisma ORM
- **Database**: CockroachDB (PostgreSQL-compatible)
- **AI**: OpenAI GPT-4 Turbo
- **Charts**: Chart.js, react-chartjs-2
- **Styling**: Tailwind CSS
- **Authentication**: NextAuth.js
- **Email**: Nodemailer (SendGrid compatible)
- **File Export**: xlsx library

### Key Libraries

- **Prisma**: Database ORM and migrations
- **OpenAI**: Natural language processing and SQL generation
- **Chart.js**: Data visualization
- **NextAuth**: Authentication and session management
- **React Hot Toast**: User notifications
- **XLSX**: Excel file generation

### Database Models

- **User**: User accounts and authentication
- **DataSource**: Database connections and configurations
- **Conversation**: Query history and context
- **StarredQuery**: Saved/favorited queries
- **Dashboard**: Dashboard configurations
- **DashboardWidget**: Individual dashboard widgets
- **SaraAgent**: Automation agent configurations
- **SaraAgentRun**: Individual agent execution results

---

## User Workflows

### Workflow 1: Ask a Question

1. User navigates to ASK SARA section
2. Selects data source from dropdown
3. Types natural language question
4. Optionally selects columns from column browser
5. Chooses output type (Text/Table/Chart)
6. Clicks submit or presses Enter
7. Views streaming response
8. Can filter columns, sort, reorder
9. Can export to Excel
10. Can drag to dashboard

### Workflow 2: Create a Dashboard

1. User asks queries in ASK SARA
2. Drags results onto dashboard canvas
3. Resizes widgets as needed
4. Reorders columns and sorts data
5. Adds notes to widgets
6. Saves dashboard with title
7. Shares dashboard via encrypted link

### Workflow 3: Automate Reports

1. User creates SARA Agent
2. Configures query and frequency
3. Sets output type and email notifications
4. Agent runs automatically in background
5. User views results in Reports section
6. Uses SARA Assistant for analysis
7. Exports individual runs to Excel

### Workflow 4: Share Insights

1. User creates dashboard
2. Clicks "Share" button
3. Copies encrypted share link
4. Shares link with stakeholders
5. Recipients view dashboard without login
6. View-only access ensures data security

---

## Security Features

### Authentication & Authorization

- **Session-Based Auth**: Secure session management via NextAuth.js
- **User Isolation**: All queries scoped to authenticated user
- **Data Source Ownership**: Users can only access their own data sources
- **Agent Ownership**: Users can only manage their own agents

### Data Protection

- **SQL Injection Prevention**: Validated and sanitized queries
- **Encrypted Credentials**: Database credentials stored securely
- **Share Token Security**: Unique, encrypted tokens for shared dashboards
- **Input Validation**: All user inputs validated before processing

### Privacy

- **Multi-Tenancy**: Complete data isolation between users
- **No Cross-User Access**: Queries cannot access other users' data
- **Secure Sharing**: Share links are token-based and encrypted

---

## Performance Features

### Optimization Strategies

- **Streaming Responses**: Real-time token streaming for faster UX
- **Query Caching**: Intelligent caching of query results
- **Lazy Loading**: Components and data loaded on demand
- **Efficient Rendering**: Optimized React rendering patterns
- **Database Pooling**: Connection pooling for better performance

### Scalability

- **Stateless API**: API routes are stateless for horizontal scaling
- **Background Jobs**: Agent execution via cron jobs
- **Async Processing**: Non-blocking query execution
- **Error Recovery**: Retry logic for failed operations

---

## Future Enhancements

### Planned Features

- [ ] User-configurable date/time settings
- [ ] Advanced column operations (filtering, grouping)
- [ ] More chart types (line charts, scatter plots)
- [ ] Dashboard templates
- [ ] Scheduled dashboard exports
- [ ] Slack/Teams integration for notifications
- [ ] Multi-recipient email notifications
- [ ] Agent result comparisons
- [ ] Custom fiscal year definitions
- [ ] Column presets and saved configurations

---

## Browser Support

- **Chrome/Edge**: Full support
- **Firefox**: Full support
- **Safari**: Full support
- **Mobile Browsers**: Responsive design support

---

## System Requirements

### Server Requirements

- Node.js 18+
- PostgreSQL-compatible database (CockroachDB recommended)
- OpenAI API key
- Email service (SendGrid, AWS SES, or similar)

### Environment Variables

- `DATABASE_URL`: Database connection string
- `NEXTAUTH_SECRET`: Authentication secret
- `OPENAI_API_KEY`: OpenAI API key
- `SENDGRID_API_KEY`: Email service API key (optional)
- `NEXTAUTH_URL`: Application URL
- `CRON_SECRET`: Secret for cron job authentication

---

## Documentation

### Available Documentation Files

- `README.md`: Getting started guide
- `SARA_AGENTS_README.md`: SARA Agents feature documentation
- `SARA_AGENTS_IMPLEMENTATION.md`: Technical implementation details
- `SARA_AGENTS_REPORTS.md`: Reports section documentation
- `SARA_AGENTS_AI_ANALYSIS.md`: AI analysis feature documentation
- `SARA_AGENTS_SETUP.md`: Setup and configuration guide
- `DATETIME_INTELLIGENCE.md`: Date/time intelligence documentation
- `COLUMN_FILTERING.md`: Column filtering feature documentation
- `STREAMING_IMPLEMENTATION.md`: Streaming feature documentation
- `QUERY_ENGINE_FLOW.md`: Query execution flow documentation

---

## Support & Maintenance

### Error Handling

- **User-Friendly Messages**: Clear error messages for users
- **Detailed Logging**: Comprehensive server-side logging
- **Error Recovery**: Automatic retry for transient failures
- **Validation**: Input validation prevents common errors

### Monitoring

- **Query Performance**: Track query execution times
- **Error Tracking**: Monitor and log errors
- **Usage Analytics**: Track feature usage (future)

---

**Version**: 2.0.0  
**Maintained By**: SARA Development Team
