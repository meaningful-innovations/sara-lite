"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Sidebar from "../Components/Sidebar";
import { DashboardCardSkeleton } from "../Components/Skeleton";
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
import { getBarChartOptions, getPieChartOptions, chartColors } from "../lib/chartConfig";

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

export default function DashboardsPage() {
  const { status } = useSession();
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
          <div className="max-w-7xl mx-auto">
            <div className="mb-8">
              <h1 className="text-3xl font-bold mb-2">All Dashboards</h1>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <DashboardCardSkeleton key={i} />
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
      <Sidebar />
      <main className="flex-1 overflow-y-auto p-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <h1 className="text-3xl font-bold">All Dashboards</h1>
            <a 
              href="/new-insight"
              className="bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-3 rounded-md font-medium transition-all duration-200 inline-block active:scale-[0.98] shadow-sm hover:shadow focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
            >
              + New Dashboard
            </a>
          </div>

          {error && (
            <div className="mb-6 p-4 bg-destructive/10 border border-destructive/50 rounded-lg text-destructive">
              <p className="font-medium mb-1">Error loading dashboards</p>
              <p className="text-sm">{error}</p>
            </div>
          )}

          {/* Dashboard Cards - 2 Column Grid */}
          {dashboards.length === 0 ? (
            <div className="border border-border rounded-lg p-12 text-center bg-card">
              <div className="mb-4 flex justify-center">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="64"
                  height="64"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-muted-foreground"
                >
                  <rect x="3" y="3" width="7" height="7"></rect>
                  <rect x="14" y="3" width="7" height="7"></rect>
                  <rect x="14" y="14" width="7" height="7"></rect>
                  <rect x="3" y="14" width="7" height="7"></rect>
                </svg>
              </div>
              <h3 className="text-xl font-semibold text-muted-foreground mb-2">No Dashboards Yet</h3>
              <p className="text-muted-foreground mb-6">
                Create your first dashboard by asking SARA a question and saving the results
              </p>
              <a
                href="/new-insight"
                className="inline-block bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-3 rounded-md font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
              >
                Create Dashboard
              </a>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {dashboards.map((dashboard) => {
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
                    <div>
                      {dashboard.description ? (
                        <p className="text-muted-foreground text-sm mb-4 line-clamp-2">
                          {dashboard.description}
                        </p>
                      ) : (
                        <p className="text-muted-foreground text-sm mb-4">
                          {widgetCount > 0 
                            ? `Dashboard with ${widgetCount} ${widgetCount === 1 ? "visualization" : "visualizations"}`
                            : "Empty dashboard"}
                        </p>
                      )}
                      {widgetCount > 0 && (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap mb-4">
                          {dashboard.widgets.slice(0, 3).map((widget) => (
                            <span
                              key={widget.id}
                              className="px-2 py-1 bg-muted rounded text-xs border border-border"
                            >
                              {widget.title || "Widget"}
                            </span>
                          ))}
                          {widgetCount > 3 && (
                            <span className="text-xs text-muted-foreground">
                              +{widgetCount - 3} more
                            </span>
                          )}
                        </div>
                      )}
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
                    </div>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}



