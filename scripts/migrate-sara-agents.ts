/**
 * Migration script for SARA Agents tables
 * 
 * This script creates the sara_agents and sara_agent_runs tables in the database.
 * Run this with: npx ts-node scripts/migrate-sara-agents.ts
 * 
 * Or manually apply the SQL from: prisma/migrations/add_sara_agents.sql
 */

import { prisma } from "../lib/prisma";
import * as fs from "fs";
import * as path from "path";

async function migrate() {
  try {
    console.log("🔄 Running SARA Agents migration...");

    // Read the SQL migration file
    const sqlPath = path.join(__dirname, "../prisma/migrations/add_sara_agents.sql");
    const sql = fs.readFileSync(sqlPath, "utf-8");

    // Split by statements (simple approach - split on semicolons outside comments)
    const statements = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--") && line.trim().length > 0)
      .join("\n")
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    console.log(`Found ${statements.length} SQL statements to execute`);

    // Execute each statement
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      console.log(`\nExecuting statement ${i + 1}/${statements.length}...`);
      try {
        await prisma.$executeRawUnsafe(statement);
        console.log("✓ Success");
      } catch (error: any) {
        // Ignore "already exists" errors
        if (
          error.message?.includes("already exists") ||
          error.message?.includes("duplicate")
        ) {
          console.log("⚠ Already exists (skipping)");
        } else {
          throw error;
        }
      }
    }

    console.log("\n✅ Migration completed successfully!");
    console.log("\nYou can now use SARA Agents features.");
  } catch (error) {
    console.error("❌ Migration failed:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

migrate();

