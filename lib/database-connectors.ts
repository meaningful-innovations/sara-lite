import { Pool as PgPool } from "pg";
import mysql from "mysql2/promise";
import sql from "mssql";
import crypto from "crypto";

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "default-key-change-in-production-32b";
const ALGORITHM = "aes-256-cbc";

// Encryption utilities
export function encryptConnectionString(connectionString: string): string {
  const iv = crypto.randomBytes(16);
  const key = Buffer.from(ENCRYPTION_KEY.padEnd(32, '0').slice(0, 32));
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  
  let encrypted = cipher.update(connectionString, "utf8", "hex");
  encrypted += cipher.final("hex");
  
  return iv.toString("hex") + ":" + encrypted;
}

export function decryptConnectionString(encrypted: string): string {
  const parts = encrypted.split(":");
  const iv = Buffer.from(parts[0], "hex");
  const encryptedText = parts[1];
  const key = Buffer.from(ENCRYPTION_KEY.padEnd(32, '0').slice(0, 32));
  
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  let decrypted = decipher.update(encryptedText, "hex", "utf8");
  decrypted += decipher.final("utf8");
  
  return decrypted;
}

// Test database connections
export async function testPostgreSQLConnection(connectionString: string): Promise<boolean> {
  let pool: PgPool | null = null;
  try {
    pool = new PgPool({ connectionString });
    await pool.query("SELECT 1");
    return true;
  } catch (error) {
    console.error("PostgreSQL connection test failed:", error);
    return false;
  } finally {
    if (pool) await pool.end();
  }
}

export async function testMySQLConnection(config: {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}): Promise<boolean> {
  let connection = null;
  try {
    connection = await mysql.createConnection(config);
    await connection.query("SELECT 1");
    return true;
  } catch (error) {
    console.error("MySQL connection test failed:", error);
    return false;
  } finally {
    if (connection) await connection.end();
  }
}

// Parse SQL Server connection string
// Format: sqlserver://host:port;database=db;user=user;password=pass;encrypt=true;trustServerCertificate=true
export function parseSQLServerConnectionString(connectionString: string): sql.config {
  // Remove sqlserver:// prefix if present
  let connStr = connectionString.replace(/^sqlserver:\/\//, '');
  
  // Parse semicolon-separated key-value pairs
  const parts = connStr.split(';');
  const config: any = {
    options: {
      encrypt: true,
      trustServerCertificate: false,
      enableArithAbort: true,
    },
  };

  // First part is host:port
  const hostPort = parts[0].split(':');
  config.server = hostPort[0];
  config.port = hostPort[1] ? parseInt(hostPort[1]) : 1433;

  // Parse remaining parts
  for (let i = 1; i < parts.length; i++) {
    const [key, value] = parts[i].split('=').map(s => s.trim());
    if (!key || !value) continue;

    switch (key.toLowerCase()) {
      case 'database':
        config.database = value;
        break;
      case 'user':
      case 'username':
        config.user = value;
        break;
      case 'password':
        config.password = value;
        break;
      case 'encrypt':
        config.options.encrypt = value.toLowerCase() === 'true';
        break;
      case 'trustservercertificate':
        config.options.trustServerCertificate = value.toLowerCase() === 'true';
        break;
    }
  }

  return config as sql.config;
}

export async function testSQLServerConnection(connectionString: string): Promise<boolean> {
  let pool: sql.ConnectionPool | null = null;
  try {
    const config = parseSQLServerConnectionString(connectionString);
    pool = await sql.connect(config);
    await pool.request().query("SELECT 1");
    return true;
  } catch (error) {
    console.error("SQL Server connection test failed:", error);
    return false;
  } finally {
    if (pool) await pool.close();
  }
}

// Execute queries
export async function executePostgreSQLQuery(
  connectionString: string,
  query: string
): Promise<any[]> {
  const pool = new PgPool({ connectionString });
  try {
    const result = await pool.query(query);
    return result.rows;
  } finally {
    await pool.end();
  }
}

export async function executeMySQLQuery(
  config: {
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
  },
  query: string
): Promise<any[]> {
  const connection = await mysql.createConnection(config);
  try {
    const [rows] = await connection.query(query);
    return rows as any[];
  } finally {
    await connection.end();
  }
}

export async function executeSQLServerQuery(
  connectionString: string,
  query: string
): Promise<any[]> {
  const config = parseSQLServerConnectionString(connectionString);
  const pool = await sql.connect(config);
  try {
    const result = await pool.request().query(query);
    return result.recordset;
  } finally {
    await pool.close();
  }
}

// Get schema information
export async function getPostgreSQLTables(connectionString: string): Promise<string[]> {
  const pool = new PgPool({ connectionString });
  try {
    const result = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    return result.rows.map((row) => row.table_name);
  } finally {
    await pool.end();
  }
}

export async function getMySQLTables(config: {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}): Promise<string[]> {
  const connection = await mysql.createConnection(config);
  try {
    const [rows] = await connection.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = ?
      ORDER BY table_name
    `, [config.database]);
    return (rows as any[]).map((row) => row.TABLE_NAME || row.table_name);
  } finally {
    await connection.end();
  }
}

// Detect if a SQL Server database is a Raiser's Edge database
export function isRaisersEdgeDatabase(connectionString: string, tables?: string[]): boolean {
  // Check connection string for Raiser's Edge indicators
  const connStrLower = connectionString.toLowerCase();
  if (connStrLower.includes('raisersedge') || connStrLower.includes('raiser\'s edge') || connStrLower.includes('re_')) {
    return true;
  }
  
  // Check table names for Raiser's Edge patterns
  if (tables && tables.length > 0) {
    const reTablePatterns = [
      /^RE_/i,           // Tables prefixed with RE_
      /^CONSTITUENT/i,   // Constituent tables
      /^GIFT/i,          // Gift tables
      /^ADDRESS/i,       // Address tables
      /^PHONE/i,         // Phone tables
      /^EMAIL/i,         // Email tables
      /^ACTION/i,        // Action tables
      /^ATTRIBUTE/i,     // Attribute tables
    ];
    
    const matchingTables = tables.filter(table => 
      reTablePatterns.some(pattern => pattern.test(table))
    );
    
    // If more than 3 tables match RE patterns, likely a RE database
    if (matchingTables.length >= 3) {
      return true;
    }
  }
  
  return false;
}

export async function getSQLServerTables(connectionString: string, isRaisersEdge: boolean = false): Promise<string[]> {
  const config = parseSQLServerConnectionString(connectionString);
  const pool = await sql.connect(config);
  try {
    let query = `
      SELECT TABLE_NAME
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_TYPE = 'BASE TABLE'
    `;
    
    // For Raiser's Edge, optionally filter to common RE tables
    // This can be customized based on specific needs
    if (isRaisersEdge) {
      // Don't filter - return all tables, but we can add filtering logic here if needed
      // Example: WHERE TABLE_NAME LIKE 'RE_%' OR TABLE_NAME LIKE 'CONSTITUENT%'
    }
    
    query += ` ORDER BY TABLE_NAME`;
    
    const result = await pool.request().query(query);
    const tables = result.recordset.map((row: any) => row.TABLE_NAME);
    
    return tables;
  } finally {
    await pool.close();
  }
}

export async function getTableColumns(
  connectionString: string,
  tableName: string,
  dbType: "postgresql" | "mysql"
): Promise<Array<{ name: string; type: string }>> {
  if (dbType === "postgresql") {
    const pool = new PgPool({ connectionString });
    try {
      const result = await pool.query(`
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = $1
        ORDER BY ordinal_position
      `, [tableName]);
      return result.rows.map((row) => ({
        name: row.column_name,
        type: row.data_type,
      }));
    } finally {
      await pool.end();
    }
  } else {
    // MySQL
    const config = parseConnectionString(connectionString);
    const connection = await mysql.createConnection(config);
    try {
      const [rows] = await connection.query(`
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = ?
        AND table_name = ?
        ORDER BY ordinal_position
      `, [config.database, tableName]);
      return (rows as any[]).map((row) => ({
        name: row.COLUMN_NAME || row.column_name,
        type: row.DATA_TYPE || row.data_type,
      }));
    } finally {
      await connection.end();
    }
  }
}

export function parseConnectionString(connectionString: string): {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
} {
  // MySQL connection string parser with URL decoding support
  // Format: mysql://user:password@host:port/database
  // Handles URL-encoded characters in password and other parts
  
  // Remove mysql:// prefix
  let connStr = connectionString.replace(/^mysql:\/\//, '');
  
  // Split at @ to separate credentials from host
  const atIndex = connStr.lastIndexOf('@');
  if (atIndex === -1) {
    throw new Error("Invalid MySQL connection string format: missing @");
  }
  
  const credentials = connStr.substring(0, atIndex);
  const hostPart = connStr.substring(atIndex + 1);
  
  // Parse credentials (user:password)
  const colonIndex = credentials.indexOf(':');
  if (colonIndex === -1) {
    throw new Error("Invalid MySQL connection string format: missing credentials separator");
  }
  
  const user = decodeURIComponent(credentials.substring(0, colonIndex));
  const password = decodeURIComponent(credentials.substring(colonIndex + 1));
  
  // Parse host part (host:port/database)
  const slashIndex = hostPart.indexOf('/');
  if (slashIndex === -1) {
    throw new Error("Invalid MySQL connection string format: missing database");
  }
  
  const hostPort = hostPart.substring(0, slashIndex);
  const database = decodeURIComponent(hostPart.substring(slashIndex + 1));
  
  // Parse host:port
  const hostColonIndex = hostPort.indexOf(':');
  let host: string;
  let port: number;
  
  if (hostColonIndex === -1) {
    host = hostPort;
    port = 3306; // Default MySQL port
  } else {
    host = hostPort.substring(0, hostColonIndex);
    port = parseInt(hostPort.substring(hostColonIndex + 1)) || 3306;
  }
  
  return {
    user,
    password,
    host,
    port,
    database,
  };
}

