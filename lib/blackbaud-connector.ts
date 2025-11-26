import { prisma } from "./prisma";
import { encryptConnectionString, decryptConnectionString } from "./database-connectors";

const BLACKBAUD_API_BASE_URL = process.env.BLACKBAUD_API_BASE_URL || "https://api.sky.blackbaud.com";

export interface BlackbaudTokenData {
  access_token: string;
  refresh_token: string;
  expires_at: number; // Unix timestamp
  token_type?: string;
  scope?: string;
}

export interface BlackbaudAPIResource {
  name: string;
  endpoint: string;
  description?: string;
  fields?: string[];
  methods?: string[];
}

export interface BlackbaudAPIResponse {
  count?: number;
  value?: any[];
  [key: string]: any;
}

/**
 * Get or refresh Blackbaud access token from data source
 */
export async function getBlackbaudAccessToken(dataSourceId: string): Promise<string> {
  const dataSource = await prisma.dataSource.findUnique({
    where: { id: dataSourceId },
  });

  if (!dataSource || dataSource.type !== "blackbaud_sky") {
    throw new Error("Data source not found or is not a Blackbaud SKY API connection");
  }

  if (!dataSource.config) {
    throw new Error("No OAuth tokens found for this data source");
  }

  let tokenData: BlackbaudTokenData;
  try {
    const decryptedConfig = decryptConnectionString(dataSource.config);
    tokenData = JSON.parse(decryptedConfig);
  } catch (error) {
    throw new Error("Failed to decrypt token data");
  }

  // Check if token needs refresh (refresh 5 minutes before expiry)
  const now = Math.floor(Date.now() / 1000);
  if (tokenData.expires_at && tokenData.expires_at - now < 300) {
    // Token expires soon, refresh it
    tokenData = await refreshBlackbaudToken(dataSourceId, tokenData.refresh_token);
  }

  return tokenData.access_token;
}

/**
 * Refresh Blackbaud OAuth token
 */
export async function refreshBlackbaudToken(
  dataSourceId: string,
  refreshToken: string
): Promise<BlackbaudTokenData> {
  const clientId = process.env.BLACKBAUD_CLIENT_ID;
  const clientSecret = process.env.BLACKBAUD_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Blackbaud OAuth credentials not configured");
  }

  try {
    const response = await fetch("https://oauth2.sky.blackbaud.com/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Token refresh failed: ${response.status} ${errorText}`);
    }

    const tokenResponse = await response.json();
    const expiresAt = Math.floor(Date.now() / 1000) + (tokenResponse.expires_in || 3600);

    const newTokenData: BlackbaudTokenData = {
      access_token: tokenResponse.access_token,
      refresh_token: tokenResponse.refresh_token || refreshToken, // Use new refresh token if provided
      expires_at: expiresAt,
      token_type: tokenResponse.token_type,
      scope: tokenResponse.scope,
    };

    // Update data source with new tokens
    const encryptedConfig = encryptConnectionString(JSON.stringify(newTokenData));
    await prisma.dataSource.update({
      where: { id: dataSourceId },
      data: { config: encryptedConfig },
    });

    return newTokenData;
  } catch (error) {
    console.error("Error refreshing Blackbaud token:", error);
    throw error;
  }
}

/**
 * Fetch available resources/endpoints from Blackbaud SKY API
 */
export async function fetchBlackbaudResources(accessToken: string): Promise<BlackbaudAPIResource[]> {
  try {
    // Common Raiser's Edge endpoints
    const commonEndpoints: BlackbaudAPIResource[] = [
      {
        name: "Constituents",
        endpoint: "/constituent/v1/constituents",
        description: "Constituent records",
        fields: ["id", "name", "email", "phone", "address"],
      },
      {
        name: "Gifts",
        endpoint: "/gift/v1/gifts",
        description: "Gift records",
        fields: ["id", "amount", "date", "constituent_id"],
      },
      {
        name: "Addresses",
        endpoint: "/constituent/v1/addresses",
        description: "Address records",
        fields: ["id", "constituent_id", "address_lines", "city", "state", "postal_code"],
      },
      {
        name: "Phones",
        endpoint: "/constituent/v1/phones",
        description: "Phone records",
        fields: ["id", "constituent_id", "number", "type"],
      },
      {
        name: "Emails",
        endpoint: "/constituent/v1/emails",
        description: "Email records",
        fields: ["id", "constituent_id", "address", "type"],
      },
    ];

    // Try to fetch actual available endpoints from API
    // Note: This may vary based on subscription and permissions
    try {
      const response = await makeBlackbaudAPIRequest(accessToken, "/", {});
      // If API provides endpoint discovery, use it
      // Otherwise, return common endpoints
    } catch (error) {
      // API may not support root endpoint discovery
      console.log("Using default Blackbaud endpoints");
    }

    return commonEndpoints;
  } catch (error) {
    console.error("Error fetching Blackbaud resources:", error);
    throw error;
  }
}

/**
 * Make a request to Blackbaud SKY API with rate limiting and error handling
 */
export async function makeBlackbaudAPIRequest(
  accessToken: string,
  endpoint: string,
  params: Record<string, any> = {},
  retries: number = 3
): Promise<BlackbaudAPIResponse> {
  const url = new URL(`${BLACKBAUD_API_BASE_URL}${endpoint}`);
  
  // Add query parameters
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      url.searchParams.append(key, String(value));
    }
  });

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
      });

      // Handle rate limiting (429 Too Many Requests)
      if (response.status === 429) {
        const retryAfter = response.headers.get("Retry-After");
        const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : Math.pow(2, attempt) * 1000;
        console.log(`Rate limited. Waiting ${waitTime}ms before retry ${attempt + 1}/${retries}`);
        await new Promise((resolve) => setTimeout(resolve, waitTime));
        continue;
      }

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Blackbaud API error: ${response.status} ${errorText}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      if (attempt === retries - 1) {
        throw error;
      }
      // Exponential backoff
      await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000));
    }
  }

  throw new Error("Failed to make Blackbaud API request after retries");
}

/**
 * Execute a query against Blackbaud SKY API
 * This function takes an API endpoint and parameters and returns formatted data
 */
export async function executeBlackbaudQuery(
  dataSourceId: string,
  endpoint: string,
  params: Record<string, any> = {}
): Promise<any[]> {
  const accessToken = await getBlackbaudAccessToken(dataSourceId);
  const response = await makeBlackbaudAPIRequest(accessToken, endpoint, params);

  // Handle pagination if response has 'value' array and 'count'
  let allData: any[] = [];
  
  if (response.value && Array.isArray(response.value)) {
    allData = response.value;
    
    // If there's a next link, fetch more pages
    // Note: Blackbaud API pagination may vary, adjust based on actual API response
    if (response["@odata.nextLink"] || (response.count && allData.length < response.count)) {
      // For now, return first page
      // Full pagination can be implemented based on actual API behavior
      console.log(`Fetched ${allData.length} of ${response.count || 'unknown'} records`);
    }
  } else if (Array.isArray(response)) {
    allData = response;
  } else {
    // Single object response
    allData = [response];
  }

  return allData;
}

/**
 * Convert Blackbaud API response to table-like format
 */
export function formatBlackbaudResponseAsTable(data: any[]): any[] {
  if (!data || data.length === 0) {
    return [];
  }

  // Flatten nested objects and arrays
  return data.map((item) => {
    const flattened: any = {};
    
    const flattenObject = (obj: any, prefix: string = "") => {
      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          const newKey = prefix ? `${prefix}_${key}` : key;
          const value = obj[key];
          
          if (value === null || value === undefined) {
            flattened[newKey] = null;
          } else if (typeof value === "object" && !Array.isArray(value) && !(value instanceof Date)) {
            // Recursively flatten nested objects
            flattenObject(value, newKey);
          } else if (Array.isArray(value)) {
            // Convert arrays to comma-separated strings or JSON
            flattened[newKey] = JSON.stringify(value);
          } else {
            flattened[newKey] = value;
          }
        }
      }
    };

    flattenObject(item);
    return flattened;
  });
}



