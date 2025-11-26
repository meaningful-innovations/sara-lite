"use client";

import { useSession, signOut } from "next-auth/react";
import Link from "next/link";

export default function Header() {
  const { data: session } = useSession();

  return (
    <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-background">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold text-foreground">SARA \</h1>
        <p className="text-sm text-muted-foreground">Meaningful Innovations</p>
      </div>
      
      <div className="flex items-center gap-4">
        {session ? (
          <>
            <span className="text-sm text-muted-foreground">
              {session.user?.name || session.user?.email}
            </span>
            <button
              onClick={() => signOut()}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-2 py-1"
            >
              Sign Out
            </button>
          </>
        ) : (
          <Link
            href="/auth/signin"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-2 py-1"
          >
            Sign In
          </Link>
        )}
      </div>
    </div>
  );
}
