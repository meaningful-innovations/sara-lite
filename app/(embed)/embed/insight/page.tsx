"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import NewInsight from "@/app/new-insight/page";

export default function EmbedInsightPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isDev = process.env.NODE_ENV === "development";
  const devBypass = searchParams.get("dev") === "true";

  useEffect(() => {
    if (status === "loading") return;

    if (!session) {
      // Dev-only: auto sign-in as test user when ?dev=true
      if (isDev && devBypass) {
        const redirect = encodeURIComponent("/embed/insight");
        window.location.href = `/api/auth/dev-login?redirect=${redirect}`;
        return;
      }
      router.replace(`/auth/signin?callbackUrl=${encodeURIComponent("/embed/insight")}`);
      return;
    }

    // Session exists; NewInsight will render
  }, [status, session, isDev, devBypass, router]);

  if (status === "loading" || !session) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-foreground">
        <div className="text-sm text-muted-foreground">
          {isDev && devBypass ? "Signing you in (dev)…" : "Loading…"}
        </div>
      </div>
    );
  }

  return <NewInsight embedMode />;
}
