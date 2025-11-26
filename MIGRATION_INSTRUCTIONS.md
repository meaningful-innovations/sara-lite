# Migration Instructions: Add Notes Column to Dashboard Widgets

## Option 1: Run SQL Directly (Recommended)

Connect to your PostgreSQL/CockroachDB database and run:

```sql
ALTER TABLE dashboard_widgets ADD COLUMN IF NOT EXISTS notes TEXT;
```

You can run this using:
- psql command line
- pgAdmin
- Any PostgreSQL client
- Your database management tool

## Option 2: Use Prisma CLI

If you have DATABASE_URL set in your environment:

```bash
cd saralite
npx prisma db push
```

Or if you want to create a proper migration:

```bash
cd saralite
npx prisma migrate dev --name add_notes_to_dashboard_widgets
```

## Verification

After running the migration, verify the column was added:

```sql
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'dashboard_widgets' AND column_name = 'notes';
```

You should see:
- column_name: notes
- data_type: text
- is_nullable: YES

## What This Does

- Adds a `notes` column to the `dashboard_widgets` table
- The column is nullable (optional), so existing widgets won't be affected
- Allows users to save notes with each dashboard widget
- Notes will persist when dashboards are saved and loaded





