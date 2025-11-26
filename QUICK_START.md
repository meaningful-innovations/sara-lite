# 🚀 SARA Quick Start Guide

## Get Started in 3 Minutes

### 1. Start the Server
```bash
cd saralite
npm run dev
```

Visit: `http://localhost:3000`

### 2. Create an Account
- Go to `http://localhost:3000/auth/signup`
- Sign up with email/password OR Google
- You'll be redirected to the homepage

### 3. Add Your First Data Source
- Click "Data Sources" in the sidebar
- Click "+ Add Data Source"
- **Option A: Test with CSV**
  - Upload any CSV file
  - Give it a name
  - Click "Upload & Connect"
  - ✅ Done! Schema automatically vectorized

- **Option B: Connect Your Database**
  - Choose "Database"
  - Enter connection string: `postgresql://user:pass@host:port/db`
  - Click "Connect"
  - ✅ Done! Tables automatically indexed

### 4. Ask SARA a Question
```bash
# Via API (get your data source ID from /data-sources)
curl -X POST http://localhost:3000/api/query/execute \
  -H "Content-Type: application/json" \
  -H "Cookie: next-auth.session-token=<your-session-token>" \
  -d '{
    "dataSourceId": "your-data-source-id",
    "query": "Show me the top 10 records",
    "outputType": "table"
  }'
```

Or integrate the `/new-insight` page with the API (see SETUP_COMPLETE.md)

## 🎯 What Happens Behind the Scenes

When you ask a question:
1. **Vector Search**: Pinecone finds relevant tables/columns semantically
2. **SQL Generation**: OpenAI generates a safe SELECT query
3. **Execution**: Query runs on your data source
4. **Summary**: AI generates natural language insights
5. **Storage**: Conversation saved for history

## 🔑 Key Features Available Now

✅ Natural language to SQL  
✅ Multi-database support (PostgreSQL, MySQL, CSV)  
✅ Semantic schema understanding  
✅ Conversation history  
✅ Dashboard creation  
✅ Dashboard sharing  
✅ Starred queries  
✅ Encrypted credentials  

## 📖 Full Documentation

See `SETUP_COMPLETE.md` for:
- Complete API reference
- All 20+ endpoints
- Testing instructions
- Deployment guide
- Architecture overview

See `IMPLEMENTATION_STATUS.md` for:
- Detailed component status
- Technical architecture
- File structure
- Dependencies

## 🆘 Quick Troubleshooting

**"Connection failed"**
- Check your database is accessible
- Verify connection string format
- Check firewall/network settings

**"Unauthorized"**
- Sign in first at `/auth/signin`
- Session cookie must be present

**"No relevant tables found"**
- Data source not vectorized yet (wait 30s after adding)
- Try more specific query
- Check Pinecone index has data

## 💬 Example Queries to Try

Once you have data connected:
- "Show me all records"
- "What is the average [column_name]?"
- "Group by [column] and count"
- "Show top 10 [column] by [other_column]"
- "Find all records where [column] is greater than 100"
- "Show me data from last month"

SARA will automatically:
- Find the right tables
- Generate appropriate SQL
- Execute safely
- Explain the results

## 🎉 You're Ready!

Your AI data analyst is ready to work. Start asking questions!

Need help? Check the detailed docs in:
- `SETUP_COMPLETE.md`
- `IMPLEMENTATION_STATUS.md`

