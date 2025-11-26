"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";

export default function Sidebar() {
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
      if (window.innerWidth < 768) {
        setIsCollapsed(true);
      }
    };
    
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Mobile: overlay sidebar
  if (isMobile && isCollapsed) {
    return (
      <button
        onClick={() => setIsCollapsed(false)}
        className="fixed top-20 left-4 z-50 p-2 bg-muted hover:bg-accent border border-border rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
        aria-label="Open menu"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="3" y1="12" x2="21" y2="12"></line>
          <line x1="3" y1="6" x2="21" y2="6"></line>
          <line x1="3" y1="18" x2="21" y2="18"></line>
        </svg>
      </button>
    );
  }

  return (
    <>
      {isMobile && !isCollapsed && (
        <div
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40"
          onClick={() => setIsCollapsed(true)}
        />
      )}
      <aside
        className={`${
          isMobile
            ? isCollapsed
              ? "hidden"
              : "fixed left-0 top-[65px] h-[calc(100vh-65px)] z-50 w-64"
            : isCollapsed
            ? "w-16"
            : "w-48"
        } border-r border-border flex flex-col transition-all duration-300 relative bg-background shadow-lg`}
      >
      {/* Toggle Button */}
      <button
        onClick={() => setIsCollapsed(!isCollapsed)}
        className="absolute -right-3 top-2 bg-muted hover:bg-accent border border-border rounded-full p-1 z-10 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
        aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform duration-300 ${
            isCollapsed ? "rotate-180" : ""
          }`}
        >
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
      </button>

      <div className="p-6">
        {/* Navigation */}
        <nav className="flex flex-col gap-4">
          <a
            href="/"
            className={`${
              pathname === "/" 
                ? "text-foreground bg-accent/30" 
                : "text-muted-foreground hover:text-foreground hover:bg-accent/20"
            } transition-colors flex items-center gap-3 group focus:outline-none rounded px-2 py-1`}
            title="Home"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
            {!isCollapsed && <span>Home</span>}
          </a>

                  <a
                    href="/dashboards"
                    className={`${
                      pathname === "/dashboards" 
                        ? "text-foreground bg-accent/30" 
                        : "text-muted-foreground hover:text-foreground hover:bg-accent/20"
                    } transition-colors flex items-center gap-3 group focus:outline-none rounded px-2 py-1`}
                    title="Dashboards"
                  >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <rect x="3" y="3" width="7" height="7"></rect>
              <rect x="14" y="3" width="7" height="7"></rect>
              <rect x="14" y="14" width="7" height="7"></rect>
              <rect x="3" y="14" width="7" height="7"></rect>
            </svg>
            {!isCollapsed && <span>Dashboards</span>}
          </a>

          <a
            href="/new-insight"
            className={`${
              pathname === "/new-insight" 
                ? "text-foreground bg-accent/30" 
                : "text-muted-foreground hover:text-foreground hover:bg-accent/20"
            } transition-colors flex items-center gap-3 group focus:outline-none rounded px-2 py-1`}
            title="Insights"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
              <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
              <line x1="12" y1="22.08" x2="12" y2="12"></line>
            </svg>
            {!isCollapsed && <span>Insights</span>}
          </a>

          <a
            href="/data-sources"
            className={`${
              pathname === "/data-sources" 
                ? "text-foreground bg-accent/30" 
                : "text-muted-foreground hover:text-foreground hover:bg-accent/20"
            } transition-colors flex items-center gap-3 group focus:outline-none rounded px-2 py-1`}
            title="Data Sources"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
              <path d="M3 5V19A9 3 0 0 0 21 19V5"></path>
              <path d="M3 12A9 3 0 0 0 21 12"></path>
            </svg>
            {!isCollapsed && <span>Data Sources</span>}
          </a>

          {/* <a
            href="#"
            className="text-muted-foreground hover:text-foreground hover:bg-accent/20 transition-colors flex items-center gap-3 group focus:outline-none rounded px-2 py-1"
            title="History"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            {!isCollapsed && <span>History</span>}
          </a> */}

          <a
            href="/sara-agents"
            className={`${
              pathname === "/sara-agents" 
                ? "text-foreground bg-accent/30" 
                : "text-muted-foreground hover:text-foreground hover:bg-accent/20"
            } transition-colors flex items-center gap-3 group focus:outline-none rounded px-2 py-1`}
            title="SARA Agents"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
              <line x1="12" y1="19" x2="12" y2="22"></line>
            </svg>
            {!isCollapsed && <span>SARA Agents</span>}
          </a>
        </nav>
      </div>
    </aside>
    </>
  );
}

