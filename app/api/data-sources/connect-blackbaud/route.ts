import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
// import { prisma } from "@/lib/prisma";
// import { encryptConnectionString } from "@/lib/database-connectors";
// import { vectorizeBlackbaudSchema, fetchBlackbaudResources } from "@/lib/blackbaud-connector";
// import { z } from "zod";

// Blackbaud connector is temporarily disabled
// const connectBlackbaudSchema = z.object({
//   name: z.string().min(1),
//   code: z.string().optional(), // OAuth authorization code
//   accessToken: z.string().optional(), // Direct token (for testing)
//   refreshToken: z.string().optional(),
//   expiresIn: z.number().optional(), // seconds until expiration
//   selectedResources: z.array(z.string()).optional(), // Array of resource names to include
// });

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Blackbaud connector is temporarily disabled
  return NextResponse.json(
    { error: "Blackbaud connector is temporarily disabled" },
    { status: 501 }
  );

  /*
  // Original implementation commented out:
  try {
    const body = await request.json();
    const { name, code, accessToken, refreshToken, expiresIn, selectedResources } = connectBlackbaudSchema.parse(body);

    let tokenData: any;

    // If code is provided, exchange it for tokens
    if (code) {
      const clientId = process.env.BLACKBAUD_CLIENT_ID;
      const clientSecret = process.env.BLACKBAUD_CLIENT_SECRET;
      const redirectUri = process.env.BLACKBAUD_REDIRECT_URI || `${process.env.NEXTAUTH_URL}/api/auth/callback/blackbaud`;

      if (!clientId || !clientSecret) {
        return NextResponse.json(
          { error: "Blackbaud OAuth credentials not configured" },
          { status: 500 }
        );
      }

      // Exchange authorization code for tokens
      const tokenResponse = await fetch("https://oauth2.sky.blackbaud.com/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
        }),
      });

      if (!tokenResponse.ok) {
        const errorText = await tokenResponse.text();
        return NextResponse.json(
          { error: `Failed to exchange authorization code: ${errorText}` },
          { status: 400 }
        );
      }

      const tokens = await tokenResponse.json();
      const expiresAt = Math.floor(Date.now() / 1000) + (tokens.expires_in || 3600);

      tokenData = {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: expiresAt,
        token_type: tokens.token_type || "Bearer",
      };
    } else if (accessToken && refreshToken) {
      // Direct token provided (for testing)
      const expiresAt = expiresIn 
        ? Math.floor(Date.now() / 1000) + expiresIn 
        : Math.floor(Date.now() / 1000) + 3600; // Default to 1 hour

      tokenData = {
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
        token_type: "Bearer",
      };
    } else {
      return NextResponse.json(
        { error: "Either authorization code or access/refresh tokens required" },
        { status: 400 }
      );
    }

    const encryptedConfig = encryptConnectionString(JSON.stringify(tokenData));

    // Fetch available resources to store in schema
    let resources;
    try {
      resources = await fetchBlackbaudResources(tokenData.access_token);
    } catch (error) {
      console.error("Error fetching Blackbaud resources:", error);
      // Continue anyway - resources can be fetched later
      resources = [];
    }

    // Store schema with resource information
    const schemaConfig = {
      resources: resources.map(r => r.name),
      endpoints: resources.map(r => ({ name: r.name, endpoint: r.endpoint, fields: r.fields })),
      selectedResources: selectedResources || resources.map(r => r.name), // Default to all if not specified
    };

    const dataSource = await prisma.dataSource.create({
      data: {
        userId: (session.user as any).id,
        name,
        type: "blackbaud_sky",
        status: "connected",
        connectionString: null, // Not used for API connections
        config: encryptedConfig,
        schema: JSON.stringify(schemaConfig),
      },
    });

    // Vectorize schema in background
    vectorizeBlackbaudSchema(dataSource.id)
      .then(() => {
        console.log(`[Blackbaud Connection] Successfully vectorized schema for dataSourceId: ${dataSource.id}`);
      })
      .catch((error) => {
        console.error(`[Blackbaud Connection] Failed to vectorize schema for dataSourceId: ${dataSource.id}:`, error);
      });

    return NextResponse.json({
      dataSource: {
        id: dataSource.id,
        name: dataSource.name,
        type: dataSource.type,
        status: dataSource.status,
        createdAt: dataSource.createdAt,
      },
    }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid input", details: error.errors },
        { status: 400 }
      );
    }

    console.error("Connect Blackbaud data source error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
  */
}
