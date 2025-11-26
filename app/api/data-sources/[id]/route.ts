import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  decryptConnectionString,
  getPostgreSQLTables,
  getMySQLTables,
  getSQLServerTables,
} from "@/lib/database-connectors";
import { vectorizeDataSourceSchema } from "@/lib/schema-vectorizer";
import { deleteDataSourceSchemas } from "@/lib/pinecone";
import { z } from "zod";

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  selectedTables: z.array(z.string()).optional(),
  primaryTable: z.string().optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const dataSource = await prisma.dataSource.findFirst({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    if (!dataSource) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }

    // Parse schema to get selected tables
    let selectedTables: string[] | undefined = undefined;
    let primaryTable: string | null = null;
    console.log('[API GET] Raw dataSource.schema:', {
      dataSourceId: id,
      hasSchema: !!dataSource.schema,
      schemaType: typeof dataSource.schema,
      schemaValue: dataSource.schema,
    });
    if (dataSource.schema) {
      try {
        const schemaData = JSON.parse(dataSource.schema);
        console.log('[API GET] Parsed schema data:', {
          dataSourceId: id,
          hasSelectedTables: 'selectedTables' in schemaData,
          selectedTables: schemaData.selectedTables,
          selectedTablesType: typeof schemaData.selectedTables,
          selectedTablesIsArray: Array.isArray(schemaData.selectedTables),
          schemaKeys: Object.keys(schemaData),
          fullSchemaData: schemaData,
        });
        // Only set selectedTables if it exists in the schema (preserve undefined if not set)
        if ('selectedTables' in schemaData) {
          // Handle both array and undefined/null cases
          if (Array.isArray(schemaData.selectedTables)) {
            selectedTables = schemaData.selectedTables;
          } else if (schemaData.selectedTables === null || schemaData.selectedTables === undefined) {
            selectedTables = undefined;
          } else {
            // Fallback: try to convert to array
            selectedTables = Array.isArray(schemaData.selectedTables) ? schemaData.selectedTables : [];
          }
          console.log('[API GET] Setting selectedTables:', selectedTables);
        } else {
          console.log('[API GET] selectedTables not found in schema');
        }
        primaryTable = schemaData.primaryTable || null;
      } catch (e) {
        console.error('[API GET] Error parsing schema:', e, 'Schema value:', dataSource.schema);
        // Schema might be in old format
      }
    } else {
      console.log('[API GET] No schema found for dataSource:', id);
    }
    
    console.log('[API GET] Final selectedTables being returned:', selectedTables);

    return NextResponse.json({
      dataSource: {
        id: dataSource.id,
        name: dataSource.name,
        type: dataSource.type,
        status: dataSource.status,
        selectedTables,
        primaryTable,
        createdAt: dataSource.createdAt,
        updatedAt: dataSource.updatedAt,
      },
    });
  } catch (error) {
    console.error("Get data source error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    console.log('[API PUT] Received request body:', {
      hasSelectedTables: 'selectedTables' in body,
      selectedTables: body.selectedTables,
      bodyKeys: Object.keys(body),
      fullBody: body,
    });
    const updateData = updateSchema.parse(body);
    console.log('[API PUT] Parsed updateData:', {
      hasSelectedTables: 'selectedTables' in updateData,
      selectedTables: updateData.selectedTables,
      updateDataKeys: Object.keys(updateData),
    });

    // Verify ownership
    const existingDataSource = await prisma.dataSource.findFirst({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    if (!existingDataSource) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }

    // Build update object
    const update: any = {};
    if (updateData.name) {
      update.name = updateData.name;
    }

    // Handle schema updates (selected tables and primary table)
    // CRITICAL: Always update schema if selectedTables is provided, even if it's an empty array
    if (updateData.selectedTables !== undefined || updateData.primaryTable !== undefined) {
      let schemaData: any = {};
      if (existingDataSource.schema) {
        try {
          schemaData = JSON.parse(existingDataSource.schema);
        } catch (e) {
          schemaData = {};
        }
      }

      if (updateData.selectedTables !== undefined) {
        console.log('[API PUT] Updating selectedTables:', {
          dataSourceId: id,
          selectedTables: updateData.selectedTables,
          isArray: Array.isArray(updateData.selectedTables),
          length: Array.isArray(updateData.selectedTables) ? updateData.selectedTables.length : 'not array',
          existingSchema: existingDataSource.schema ? JSON.parse(existingDataSource.schema) : null,
        });
        // Always save selectedTables, even if it's an empty array
        schemaData.selectedTables = updateData.selectedTables;
        console.log('[API PUT] schemaData after update:', schemaData);
      }
      if (updateData.primaryTable !== undefined) {
        schemaData.primaryTable = updateData.primaryTable || null;
      }

      update.schema = JSON.stringify(schemaData);
      console.log('[API PUT] Final schema being saved:', update.schema);

      // If selected tables changed, re-vectorize schema
      if (updateData.selectedTables !== undefined) {
        const connectionString = decryptConnectionString(existingDataSource.connectionString!);
        
        // Delete old vectors for this data source
        await deleteDataSourceSchemas(existingDataSource.id);
        
        // Vectorize new selected tables in background
        vectorizeDataSourceSchema(
          existingDataSource.id,
          connectionString,
          existingDataSource.type,
          updateData.selectedTables.length > 0 ? updateData.selectedTables : undefined
        ).catch((error) => {
          console.error("Failed to re-vectorize schema:", error);
        });
      }
    } else {
      console.log('[API PUT] No schema update needed - selectedTables and primaryTable are both undefined');
    }

    console.log('[API PUT] About to save to database, update object:', {
      hasSchema: 'schema' in update,
      schema: update.schema,
      updateKeys: Object.keys(update),
      fullUpdate: update,
    });

    const updatedDataSource = await prisma.dataSource.update({
      where: { id },
      data: update,
    });

    console.log('[API PUT] After database update, updatedDataSource.schema:', {
      hasSchema: !!updatedDataSource.schema,
      schema: updatedDataSource.schema,
    });

    // Parse schema for response
    let selectedTables: string[] | undefined = undefined;
    let primaryTable: string | null = null;
    if (updatedDataSource.schema) {
      try {
        const schemaData = JSON.parse(updatedDataSource.schema);
        console.log('[API PUT Response] Parsed schema data:', {
          dataSourceId: id,
          hasSelectedTables: 'selectedTables' in schemaData,
          selectedTables: schemaData.selectedTables,
          schemaKeys: Object.keys(schemaData),
          fullSchema: schemaData,
        });
        // Only set selectedTables if it exists in the schema (preserve undefined if not set)
        if ('selectedTables' in schemaData) {
          selectedTables = schemaData.selectedTables || [];
          console.log('[API PUT Response] Setting selectedTables in response:', selectedTables);
        } else {
          console.log('[API PUT Response] selectedTables not found in schema');
        }
        primaryTable = schemaData.primaryTable || null;
      } catch (e) {
        console.error('[API PUT Response] Error parsing schema:', e);
        // Schema might be in old format
      }
    } else {
      console.log('[API PUT Response] No schema found for dataSource:', id);
    }

    return NextResponse.json({
      dataSource: {
        id: updatedDataSource.id,
        name: updatedDataSource.name,
        type: updatedDataSource.type,
        status: updatedDataSource.status,
        selectedTables,
        primaryTable,
        createdAt: updatedDataSource.createdAt,
        updatedAt: updatedDataSource.updatedAt,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Update data source error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    // Verify ownership
    const dataSource = await prisma.dataSource.findFirst({
      where: {
        id,
        userId: (session.user as any).id,
      },
    });

    if (!dataSource) {
      return NextResponse.json({ error: "Data source not found" }, { status: 404 });
    }

    // Delete vectors from Pinecone
    await deleteDataSourceSchemas(dataSource.id);

    // Delete from database (cascade will handle related records)
    await prisma.dataSource.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete data source error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

