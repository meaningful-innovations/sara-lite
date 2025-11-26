import { NextAuthOptions } from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "./prisma";
import bcrypt from "bcrypt";

// Custom Blackbaud SKY API OAuth provider
function BlackbaudProvider(options: {
  clientId: string;
  clientSecret: string;
  redirectUri?: string;
}) {
  return {
    id: "blackbaud",
    name: "Blackbaud",
    type: "oauth",
    authorization: {
      url: "https://oauth2.sky.blackbaud.com/authorization",
      params: {
        response_type: "code",
        client_id: options.clientId,
        redirect_uri: options.redirectUri || `${process.env.NEXTAUTH_URL}/api/auth/callback/blackbaud`,
        scope: "offline_access",
      },
    },
    token: {
      url: "https://oauth2.sky.blackbaud.com/token",
      async request(context: any) {
        const tokens = await fetch("https://oauth2.sky.blackbaud.com/token", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code: context.params.code,
            client_id: options.clientId,
            client_secret: options.clientSecret,
            redirect_uri: options.redirectUri || `${process.env.NEXTAUTH_URL}/api/auth/callback/blackbaud`,
          }),
        }).then((res) => res.json());

        return { tokens };
      },
    },
    userinfo: {
      url: "https://api.sky.blackbaud.com/v1/userinfo",
      async request(context: any) {
        const userinfo = await fetch("https://api.sky.blackbaud.com/v1/userinfo", {
          headers: {
            Authorization: `Bearer ${context.tokens.access_token}`,
          },
        }).then((res) => res.json());

        return userinfo;
      },
    },
    client: {
      id: options.clientId,
      secret: options.clientSecret,
    },
    profile(profile: any) {
      return {
        id: profile.sub || profile.id,
        email: profile.email,
        name: profile.name,
      };
    },
  };
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as any,
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    ...(process.env.BLACKBAUD_CLIENT_ID && process.env.BLACKBAUD_CLIENT_SECRET
      ? [
          BlackbaudProvider({
            clientId: process.env.BLACKBAUD_CLIENT_ID,
            clientSecret: process.env.BLACKBAUD_CLIENT_SECRET,
            redirectUri: process.env.BLACKBAUD_REDIRECT_URI,
          }) as any,
        ]
      : []),
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Invalid credentials");
        }

        const user = await prisma.user.findUnique({
          where: {
            email: credentials.email
          }
        });

        if (!user || !user.password) {
          throw new Error("Invalid credentials");
        }

        const isCorrectPassword = await bcrypt.compare(
          credentials.password,
          user.password
        );

        if (!isCorrectPassword) {
          throw new Error("Invalid credentials");
        }

        return user;
      }
    })
  ],
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  session: {
    strategy: "jwt"
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
      }
      return session;
    }
  },
  secret: process.env.NEXTAUTH_SECRET,
};

