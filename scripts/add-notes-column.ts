/**
 * Migration script to add notes column to dashboard_widgets table
 * Run with: npx tsx scripts/add-notes-column.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Adding notes column to dashboard_widgets table...');
  
  try {
    // Execute the migration SQL
    await prisma.$executeRawUnsafe(`
      ALTER TABLE dashboard_widgets 
      ADD COLUMN IF NOT EXISTS notes TEXT;
    `);
    
    console.log('✅ Successfully added notes column to dashboard_widgets table');
    
    // Verify the column was added
    const result = await prisma.$queryRawUnsafe<Array<{column_name: string, data_type: string, is_nullable: string}>>(`
      SELECT column_name, data_type, is_nullable 
      FROM information_schema.columns 
      WHERE table_name = 'dashboard_widgets' AND column_name = 'notes';
    `);
    
    if (result.length > 0) {
      console.log('✅ Verification: Column exists');
      console.log(`   - Column: ${result[0].column_name}`);
      console.log(`   - Type: ${result[0].data_type}`);
      console.log(`   - Nullable: ${result[0].is_nullable}`);
    } else {
      console.log('⚠️  Warning: Could not verify column was added');
    }
  } catch (error) {
    console.error('❌ Error adding notes column:', error);
    throw error;
  }
}

main()
  .catch((e) => {
    console.error('Migration failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });





