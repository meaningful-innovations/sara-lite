import { Pinecone } from "@pinecone-database/pinecone";
import { generateEmbedding } from "./openai";

let pineconeClient: Pinecone | null = null;

export function getPineconeClient(): Pinecone {
  if (!pineconeClient) {
    pineconeClient = new Pinecone({
      apiKey: process.env.PINECONE_API_KEY!,
    });
  }
  return pineconeClient;
}

export interface SchemaMetadata {
  dataSourceId: string;
  tableName: string;
  columns: string[];
  columnTypes: Record<string, string>;
  sampleValues?: Record<string, string[]>;
  relationships?: string[];
  description?: string;
}

export async function upsertSchemaEmbedding(
  id: string,
  metadata: SchemaMetadata
): Promise<void> {
  const pinecone = getPineconeClient();
  const indexName = process.env.PINECONE_INDEX_NAME!;
  const index = pinecone.index(indexName);

  // Create a searchable text representation of the schema
  const schemaText = createSchemaText(metadata);

  // Generate embedding
  const embedding = await generateEmbedding(schemaText);

  // Upsert to Pinecone
  await index.upsert([
    {
      id,
      values: embedding,
      metadata: {
        dataSourceId: metadata.dataSourceId,
        tableName: metadata.tableName,
        columns: JSON.stringify(metadata.columns),
        columnTypes: JSON.stringify(metadata.columnTypes),
        sampleValues: metadata.sampleValues ? JSON.stringify(metadata.sampleValues) : "",
        relationships: metadata.relationships ? JSON.stringify(metadata.relationships) : "",
        description: metadata.description || "",
        schemaText,
      },
    },
  ]);
}

export async function searchRelevantTables(
  query: string,
  dataSourceId: string,
  topK: number = 5
): Promise<SchemaMetadata[]> {
  const pinecone = getPineconeClient();
  const indexName = process.env.PINECONE_INDEX_NAME!;
  const index = pinecone.index(indexName);

  // Generate embedding for the query
  const queryEmbedding = await generateEmbedding(query);

  // Search Pinecone with higher topK to get more candidates, then filter
  // This helps catch relevant tables that might have lower similarity scores
  const searchTopK = Math.max(topK * 2, 10); // Get 2x more results for filtering
  
  const results = await index.query({
    vector: queryEmbedding,
    filter: { dataSourceId },
    topK: searchTopK,
    includeMetadata: true,
  });

  // Hybrid approach: Combine semantic similarity with keyword matching
  const queryLower = query.toLowerCase();
  const queryWords = queryLower.split(/\s+/).filter(w => w.length > 2);
  
  // Score each result with both semantic similarity and keyword matching
  const scoredResults = results.matches.map((match) => {
    const metadata = match.metadata as any;
    const schemaText = metadata.schemaText?.toLowerCase() || "";
    const tableName = metadata.tableName?.toLowerCase() || "";
    const columns = JSON.parse(metadata.columns || "[]");
    const columnsText = columns.join(" ").toLowerCase();
    
    // Semantic similarity score (from Pinecone)
    const semanticScore = match.score || 0;
    
    // Keyword matching score
    let keywordScore = 0;
    queryWords.forEach(word => {
      // Exact matches in table name (high weight)
      if (tableName.includes(word)) {
        keywordScore += 3;
      }
      // Matches in column names (medium weight)
      if (columnsText.includes(word)) {
        keywordScore += 2;
      }
      // Matches in schema text (low weight)
      if (schemaText.includes(word)) {
        keywordScore += 1;
      }
    });
    
    // Normalize keyword score (0-1 range)
    const normalizedKeywordScore = Math.min(keywordScore / (queryWords.length * 3), 1);
    
    // Combined score: 70% semantic, 30% keyword
    const combinedScore = (semanticScore * 0.7) + (normalizedKeywordScore * 0.3);
    
    return {
      match,
      metadata,
      combinedScore,
      semanticScore,
      keywordScore: normalizedKeywordScore,
    };
  });

  // Sort by combined score and take top K
  scoredResults.sort((a, b) => b.combinedScore - a.combinedScore);
  const topResults = scoredResults.slice(0, topK);

  console.log(`[Pinecone Search] Query: "${query}"`);
  console.log(`[Pinecone Search] Found ${results.matches.length} candidates, selected top ${topK} with hybrid scoring`);
  topResults.forEach((result, idx) => {
    console.log(`[Pinecone Search] ${idx + 1}. ${result.metadata.tableName} (semantic: ${result.semanticScore.toFixed(3)}, keyword: ${result.keywordScore.toFixed(3)}, combined: ${result.combinedScore.toFixed(3)})`);
  });

  // Parse results back to SchemaMetadata
  return topResults.map(({ metadata }) => {
    return {
      dataSourceId: metadata.dataSourceId,
      tableName: metadata.tableName,
      columns: JSON.parse(metadata.columns),
      columnTypes: JSON.parse(metadata.columnTypes),
      sampleValues: metadata.sampleValues ? JSON.parse(metadata.sampleValues) : undefined,
      relationships: metadata.relationships ? JSON.parse(metadata.relationships) : undefined,
      description: metadata.description,
    };
  });
}

export async function deleteDataSourceSchemas(dataSourceId: string): Promise<void> {
  const pinecone = getPineconeClient();
  const indexName = process.env.PINECONE_INDEX_NAME!;
  const index = pinecone.index(indexName);

  // Delete all vectors with this dataSourceId
  await index.deleteMany({ dataSourceId });
}

function createSchemaText(metadata: SchemaMetadata): string {
  // Enhanced schema text with more context for better semantic matching
  let text = `Database table: ${metadata.tableName}\n`;
  
  // Add table name variations and synonyms for better matching
  // e.g., "constituents" might be searched as "donors", "users", "people"
  const tableNameLower = metadata.tableName.toLowerCase();
  text += `Also known as: ${metadata.tableName}\n`;
  
  if (metadata.description) {
    text += `Description: ${metadata.description}\n`;
  }

  text += `Contains columns:\n`;
  metadata.columns.forEach((col) => {
    const type = metadata.columnTypes[col];
    const samples = metadata.sampleValues?.[col]?.join(", ");
    const colLower = col.toLowerCase();
    
    // Add column with type and context
    text += `  - Column "${col}" (${type})`;
    
    // Add sample values for better semantic understanding
    if (samples) {
      text += ` with example values: ${samples}`;
    }
    
    // Add column name variations (common synonyms)
    // This helps match queries like "donation amount" to "GIFTAMOUNT"
    if (colLower.includes('amount') || colLower.includes('gift') || colLower.includes('donation')) {
      text += ` [related to: donations, gifts, contributions, payments]`;
    }
    if (colLower.includes('date') || colLower.includes('time') || colLower.includes('year')) {
      text += ` [related to: dates, time, years, periods]`;
    }
    if (colLower.includes('name') || colLower.includes('title')) {
      text += ` [related to: names, titles, labels]`;
    }
    if (colLower.includes('id') || colLower.includes('key')) {
      text += ` [related to: identifiers, keys, references]`;
    }
    
    text += `\n`;
  });

  // Add column names as a searchable list for keyword matching
  text += `All column names: ${metadata.columns.join(", ")}\n`;

  if (metadata.relationships && metadata.relationships.length > 0) {
    text += `Relationships:\n`;
    metadata.relationships.forEach((rel) => {
      text += `  - ${rel}\n`;
    });
  }

  return text;
}

