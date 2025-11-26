"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Sidebar from "./Components/Sidebar";
import { DashboardCardSkeleton } from "./Components/Skeleton";
import { Bar, Pie } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { getBarChartOptions, getPieChartOptions, chartColors } from "./lib/chartConfig";

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

interface Dashboard {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  widgets: Array<{
    id: string;
    title: string;
    visualizationType: string;
    result: string;
    size: string;
  }>;
}

export default function Home() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
      return;
    }

    if (status === "authenticated") {
      fetchDashboards();
    }
  }, [status, router]);

  async function fetchDashboards() {
    try {
      setIsLoading(true);
      setError(null);
      const response = await fetch("/api/dashboards");
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMessage = errorData.error || `Failed to fetch dashboards: ${response.status}`;
        console.error("Failed to fetch dashboards:", response.status, response.statusText, errorData);
        setError(errorMessage);
        setDashboards([]);
        return;
      }
      
      const data = await response.json();
      console.log("Fetched dashboards:", data);
      
      if (data.dashboards && Array.isArray(data.dashboards)) {
        setDashboards(data.dashboards);
        console.log(`Loaded ${data.dashboards.length} dashboard(s)`);
      } else {
        console.warn("Unexpected dashboard data format:", data);
        setError("Unexpected data format received from server");
        setDashboards([]);
      }
    } catch (error) {
      console.error("Failed to fetch dashboards:", error);
      setError(error instanceof Error ? error.message : "Failed to fetch dashboards");
      setDashboards([]);
    } finally {
      setIsLoading(false);
    }
  }

  function formatDate(dateString: string) {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function prepareChartData(data: any[], type: "bar" | "pie") {
    if (!data || data.length === 0) {
      return { labels: [], datasets: [] };
    }

    const columns = Object.keys(data[0]);
    
    // Find numeric columns
    const numericColumns = columns.filter((col) => {
      return data.some((row) => {
        const val = row[col];
        return typeof val === "number" || (!isNaN(parseFloat(String(val))) && isFinite(parseFloat(String(val))));
      });
    });

    // Find text/category column (usually first non-numeric column)
    const categoryColumn = columns.find((col) => !numericColumns.includes(col)) || columns[0];
    const valueColumn = numericColumns[0] || columns[1] || columns[0];

    if (type === "bar") {
      const labels = data.map((row) => String(row[categoryColumn] || "")).slice(0, 10);
      const values = data.map((row) => {
        const val = row[valueColumn];
        return typeof val === "number" ? val : parseFloat(String(val)) || 0;
      }).slice(0, 10);

      return {
        labels,
        datasets: [
          {
            label: valueColumn,
            data: values,
            backgroundColor: "rgba(59, 130, 246, 0.5)",
            borderColor: "rgba(59, 130, 246, 1)",
            borderWidth: 1,
          },
        ],
      };
    } else {
      // Pie chart
      const labels = data.map((row) => String(row[categoryColumn] || "")).slice(0, 8);
      const values = data.map((row) => {
        const val = row[valueColumn];
        return typeof val === "number" ? val : parseFloat(String(val)) || 0;
      }).slice(0, 8);

      const colors = chartColors.primary;

      return {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors.slice(0, labels.length),
            borderColor: colors.map(c => c.replace('0.8', '1')),
            borderWidth: 1,
          },
        ],
      };
    }
  }

  function renderWidgetPreview(widget: { visualizationType: string; result: string; title: string }) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let parsedData: any[] = [];
    
    try {
      parsedData = JSON.parse(widget.result);
    } catch {
      return (
        <div className="text-muted-foreground text-sm">
          Invalid data
        </div>
      );
    }

    if (widget.visualizationType === "bar_chart") {
      const chartData = prepareChartData(parsedData, "bar");
      return (
        <div className="w-full h-full p-2">
          <Bar
            data={chartData}
            options={{
              ...getBarChartOptions(),
              plugins: {
                ...getBarChartOptions().plugins,
                legend: { display: false },
                tooltip: { enabled: false },
              },
              scales: {
                ...getBarChartOptions().scales,
                x: {
                  ...getBarChartOptions().scales?.x,
                  ticks: { display: false },
                  grid: { display: false },
                },
                y: {
                  ...getBarChartOptions().scales?.y,
                  ticks: { display: false },
                  grid: { display: false },
                },
              },
            }}
          />
        </div>
      );
    }

    if (widget.visualizationType === "pie_chart") {
      const chartData = prepareChartData(parsedData, "pie");
      return (
        <div className="w-full h-full p-4 flex items-center justify-center">
          <Pie
            data={chartData}
            options={{
              ...getPieChartOptions(),
              plugins: {
                ...getPieChartOptions().plugins,
                legend: { display: false },
                tooltip: { enabled: false },
              },
            }}
          />
        </div>
      );
    }

    // For tables, show a mini table preview
    if (widget.visualizationType === "table" && parsedData.length > 0) {
      const columns = Object.keys(parsedData[0]).slice(0, 3);
      const rows = parsedData.slice(0, 3);
      
      return (
        <div className="w-full h-full p-2 overflow-hidden">
          <table className="w-full text-[10px]">
            <thead className="bg-muted/50">
              <tr>
                {columns.map((col) => (
                  <th key={col} className="p-1 text-left truncate font-medium">
                    {col.length > 10 ? col.substring(0, 10) + '...' : col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-muted-foreground">
              {rows.map((row, idx) => (
                <tr key={idx} className="border-t border-border">
                  {columns.map((col) => (
                    <td key={col} className="p-1 truncate">
                      {String(row[col]).length > 12 ? String(row[col]).substring(0, 12) + '...' : String(row[col])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div className="text-muted-foreground text-sm">
        No preview available
      </div>
    );
  }

  if (status === "loading" || isLoading) {
    return (
      <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
        <Sidebar />
        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-5xl mx-auto">
            <DashboardCardSkeleton className="h-32 w-full mb-8" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {Array.from({ length: 2 }).map((_, i) => (
                <DashboardCardSkeleton key={i} />
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Get user's name from session
  const userName = session?.user?.name || session?.user?.email?.split("@")[0] || "User";
  
  // Get 2 most recent dashboards
  const recentDashboards = dashboards.slice(0, 2);

  return (
    <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
      <Sidebar />
      <main className="flex-1 overflow-y-auto p-8">
        <div className="max-w-5xl mx-auto">
          {/* Welcome Section */}
          <div className="mb-12">
            <h1 className="text-4xl font-bold mb-2">
              Welcome Back, {userName}
            </h1>
            <p className="text-xl text-muted-foreground">
              Meaningful Innovations
            </p>
          </div>

          {error && (
            <div className="mb-6 p-4 bg-destructive/10 border border-destructive/50 rounded-lg text-destructive">
              <p className="font-medium mb-1">Error loading dashboards</p>
              <p className="text-sm">{error}</p>
            </div>
          )}

          {/* Quick Actions */}
          <div className="mb-12">
            <h2 className="text-2xl font-semibold mb-6">Quick Actions</h2>
            <div className="flex flex-col sm:flex-row gap-4">
              <a
                href="/new-insight"
                className="flex-1 bg-card hover:bg-accent border-2 border-primary text-foreground px-8 py-6 rounded-lg font-medium transition-all duration-200 text-center active:scale-[0.98] shadow-sm hover:shadow focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
              >
                <div className="flex flex-col items-center gap-2">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="32"
                    height="32"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="text-primary"
                  >
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                  </svg>
                  <span className="text-lg">Ask SARA</span>
                </div>
              </a>
              <a
                href="/sara-agents"
                className="flex-1 bg-card hover:bg-accent border-2 border-primary text-foreground px-8 py-6 rounded-lg font-medium transition-all duration-200 text-center active:scale-[0.98] shadow-sm hover:shadow focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
              >
                <div className="flex flex-col items-center gap-2">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="32"
                    height="32"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="text-primary"
                  >
                    <circle cx="12" cy="12" r="3"></circle>
                    <path d="M12 1v6m0 6v6"></path>
                    <path d="m4.93 4.93 4.24 4.24m5.66 5.66 4.24 4.24"></path>
                    <path d="m19.07 4.93-4.24 4.24m-5.66 5.66-4.24 4.24"></path>
                  </svg>
                  <span className="text-lg">SARA Agents</span>
                </div>
              </a>
            </div>
          </div>

          {/* Recent Dashboards */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-semibold">Recent Dashboards</h2>
              {dashboards.length > 2 && (
                <a
                  href="/dashboards"
                  className="text-primary hover:text-primary/80 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-3 py-1"
                >
                  View All Saved Dashboards →
                </a>
              )}
            </div>

            {recentDashboards.length === 0 ? (
              <div className="border border-border rounded-lg p-8 text-center bg-card">
                <p className="text-muted-foreground mb-4">No dashboards yet</p>
                <a
                  href="/new-insight"
                  className="inline-block bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-3 rounded-md font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
                >
                  Create Your First Dashboard
                </a>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {recentDashboards.map((dashboard) => {
                  const firstWidget = dashboard.widgets && dashboard.widgets.length > 0 ? dashboard.widgets[0] : null;
                  const widgetCount = dashboard.widgets ? dashboard.widgets.length : 0;
                  
                  return (
                    <a
                      key={dashboard.id}
                      href={`/insight/${dashboard.id}`}
                      className="block border border-border rounded-lg p-6 hover:border-primary/50 hover:bg-accent/50 transition-all duration-200 cursor-pointer group active:scale-[0.99] bg-card"
                    >
                      <div className="mb-4">
                        <p className="text-sm text-muted-foreground mb-2">
                          {formatDate(dashboard.updatedAt)} - {widgetCount} {widgetCount === 1 ? "widget" : "widgets"}
                        </p>
                        <p className="text-lg font-medium mb-4 group-hover:text-primary transition-colors">
                          {dashboard.title || "Untitled Dashboard"}
                        </p>
                      </div>
                      <div className="bg-muted rounded-lg h-48 w-full flex items-center justify-center border border-border mb-4 overflow-hidden">
                        {firstWidget ? (
                          renderWidgetPreview(firstWidget)
                        ) : (
                          <div className="text-muted-foreground text-sm">No preview available</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-sm text-primary opacity-0 group-hover:opacity-100 transition-opacity">
                        <span>View Dashboard</span>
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
                        >
                          <polyline points="9 18 15 12 9 6"></polyline>
                        </svg>
                      </div>
                    </a>
                  );
                })}
              </div>
            )}

            {dashboards.length === 0 && (
              <div className="border border-border rounded-lg p-8 text-center bg-card mt-6">
                <p className="text-muted-foreground mb-4">No dashboards yet</p>
                <a
                  href="/new-insight"
                  className="inline-block bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-3 rounded-md font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
                >
                  Create Your First Dashboard
                </a>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
