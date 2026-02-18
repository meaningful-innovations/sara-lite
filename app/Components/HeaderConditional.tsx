"use client";

import { usePathname } from "next/navigation";
import Header from "./header";

/**
 * Renders the main app Header except on embed routes (/embed/*),
 * so the host app can show SARA in a tab without SARA's chrome.
 */
export default function HeaderConditional() {
  const pathname = usePathname();
  if (pathname?.startsWith("/embed")) {
    return null;
  }
  return <Header />;
}
