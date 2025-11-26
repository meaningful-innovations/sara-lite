"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Sidebar from "../../Components/Sidebar";
import { Bar, Pie } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
} from "chart.js";
import { DashboardCardSkeleton, TextSkeleton } from "../../Components/Skeleton";
import { getBarChartOptions, getPieChartOptions, chartColors } from "../../lib/chartConfig";

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement
);

interface DashboardWidget {
  id: string;
  title: string;
  query: string;
  sql?: string;
  result: string; // JSON string
  visualizationType: "table" | "bar_chart" | "pie_chart" | "text";
  position: number;
  size: string; // JSON string with colSpan and rowSpan
  notes?: string | null; // Optional notes for the widget
}

interface Dashboard {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  widgets: DashboardWidget[];
}

// Helper function to format numbers with commas
function formatNumber(value: any): string {
  if (value === null || value === undefined || value === '') return '';
  const num = typeof value === 'string' ? parseFloat(value.replace(/[^0-9.-]/g, '')) : Number(value);
  if (isNaN(num)) return String(value);
  return num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// Helper function to detect if a column contains numeric/money values
function isNumericColumn(data: any[], column: string): boolean {
  if (data.length === 0) return false;
  const sampleSize = Math.min(10, data.length);
  let numericCount = 0;
  
  for (let i = 0; i < sampleSize; i++) {
    const value = data[i][column];
    if (value === null || value === undefined || value === '') continue;
    const num = typeof value === 'string' ? parseFloat(value.replace(/[^0-9.-]/g, '')) : Number(value);
    if (!isNaN(num)) numericCount++;
  }
  
  // Consider it numeric if at least 70% of sample values are numeric
  return numericCount / sampleSize >= 0.7;
}

// Helper function to detect money/amount columns
function isMoneyColumn(columnName: string, data: any[]): boolean {
  const colLower = columnName.toLowerCase();
  const moneyKeywords = ['amount', 'price', 'cost', 'total', 'sum', 'value', 'donation', 'gift', 'payment', 'fee', 'revenue', 'income'];
  return moneyKeywords.some(keyword => colLower.includes(keyword)) || isNumericColumn(data, columnName);
}

// Helper function to format column names for human readability
function formatColumnName(columnName: string): string {
  if (!columnName) return columnName;
  
  // Check if the entire column name is all caps (excluding numbers and special chars)
  const isAllCaps = columnName === columnName.toUpperCase() && /[A-Z]/.test(columnName);
  
  // Replace underscores and hyphens with spaces
  let formatted = columnName.replace(/[_-]/g, ' ');
  
  // If it's all caps and a single word (no spaces), try to split compound words
  if (isAllCaps && !formatted.includes(' ')) {
    // Common word patterns to split on (e.g., FULLNAME -> FULL NAME, USERID -> USER ID)
    // Split before common word endings/patterns
    formatted = formatted
      .replace(/([A-Z]+)(NAME|ID|DATE|TIME|TYPE|CODE|KEY|VALUE|AMOUNT|COUNT|TOTAL|SUM|AVG|MAX|MIN|STATUS|LEVEL|RATE|SIZE|SORT|ORDER)/g, '$1 $2')
      .replace(/(FULL|FIRST|LAST|MIDDLE|USER|ACCOUNT|CUSTOMER|CLIENT|MEMBER|DONOR|GIFT|PAYMENT|TRANSACTION|ORDER|ITEM|PRODUCT|CATEGORY|GROUP|TEAM|DEPARTMENT|COMPANY|ORGANIZATION)([A-Z]+)/g, '$1 $2');
  }
  
  // Handle camelCase: insert space before capital letters (but not the first one)
  formatted = formatted.replace(/([a-z])([A-Z])/g, '$1 $2');
  
  // Split by spaces and capitalize each word
  const words = formatted.split(/\s+/);
  formatted = words
    .map(word => {
      // If original column was all caps, convert each word to title case
      if (isAllCaps) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      // Preserve common abbreviations if they're all caps (unless it's a known abbreviation)
      if (word.match(/^[A-Z]{2,}$/)) {
        // Only preserve known abbreviations like ID, API, URL, etc.
        const knownAbbreviations = ['ID', 'API', 'URL', 'HTTP', 'HTTPS', 'SQL', 'XML', 'JSON', 'PDF', 'CSV'];
        if (knownAbbreviations.includes(word)) {
          return word;
        }
        // Otherwise convert to title case
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      // Capitalize first letter, lowercase the rest
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
  
  return formatted.trim();
}

function renderTable(data: any[], maxRows: number = 20) {
  if (!data || data.length === 0) {
    return <p className="text-muted-foreground p-4 text-sm">No data available</p>;
  }

  const columns = Object.keys(data[0]);
  const displayData = data.slice(0, maxRows);

  const formatCellValue = (value: any, column: string): string => {
    if (value === null || value === undefined || value === '') return '';
    
    // Format money/numeric columns
    if (isMoneyColumn(column, data)) {
      return formatNumber(value);
    }
    
    return String(value);
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted">
          <tr className="border-b border-border">
            {columns.map((col) => (
              <th key={col} className="text-left p-2.5 font-medium text-xs text-foreground">
                {formatColumnName(col)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-muted-foreground">
          {displayData.map((row, idx) => (
            <tr key={idx} className="border-b border-border hover:bg-muted/50 transition-colors">
              {columns.map((col) => (
                <td key={col} className="p-2.5 text-xs">
                  {formatCellValue(row[col], col)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {data.length > maxRows && (
        <div className="p-2 text-xs text-muted-foreground text-center bg-muted border-t border-border">
          Showing {maxRows} of {data.length} rows
        </div>
      )}
    </div>
  );
}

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
    const labels = data.map((row) => String(row[categoryColumn] || "")).slice(0, 20);
    const values = data.map((row) => {
      const val = row[valueColumn];
      return typeof val === "number" ? val : parseFloat(String(val)) || 0;
    }).slice(0, 20);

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
    const labels = data.map((row) => String(row[categoryColumn] || "")).slice(0, 10);
    const values = data.map((row) => {
      const val = row[valueColumn];
      return typeof val === "number" ? val : parseFloat(String(val)) || 0;
    }).slice(0, 10);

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

export default function InsightView() {
  const params = useParams();
  const router = useRouter();
  const { status } = useSession();
  const id = params.id as string;
  
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [isGeneratingShare, setIsGeneratingShare] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
      return;
    }

    if (status === "authenticated") {
      fetchDashboard();
    }
  }, [id, status, router]);

  async function fetchDashboard() {
    try {
      setIsLoading(true);
      setError(null);
      
      const response = await fetch(`/api/dashboards/${id}`);
      
      if (!response.ok) {
        if (response.status === 404) {
          setError("Dashboard not found");
        } else {
          const errorData = await response.json().catch(() => ({}));
          setError(errorData.error || "Failed to load dashboard");
        }
        return;
      }

      const data = await response.json();
      setDashboard(data.dashboard);
    } catch (error) {
      console.error("Failed to fetch dashboard:", error);
      setError(error instanceof Error ? error.message : "Failed to load dashboard");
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

  async function handleShareDashboard() {
    if (!id) return;

    setIsGeneratingShare(true);
    try {
      const response = await fetch(`/api/dashboards/${id}/share`, {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Failed to generate share link");
      }

      const data = await response.json();
      // Construct URL using current origin for correct environment
      const fullShareUrl = `${window.location.origin}/shared/${data.shareToken}`;
      setShareUrl(fullShareUrl);
      setShowShareModal(true);
    } catch (error) {
      console.error("Failed to share dashboard:", error);
      alert(error instanceof Error ? error.message : "Failed to share dashboard");
    } finally {
      setIsGeneratingShare(false);
    }
  }

  function copyShareLink() {
    navigator.clipboard.writeText(shareUrl);
    alert("Link copied to clipboard!");
  }

  if (status === "loading" || isLoading) {
    return (
      <div className="flex h-[calc(100vh-65px)] bg-black text-white">
        <Sidebar />
        <main className="flex-1 overflow-y-auto flex items-center justify-center">
          <div>Loading dashboard...</div>
        </main>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="flex h-[calc(100vh-65px)] bg-background text-foreground">
        <Sidebar />
        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-5xl">
            <div className="border border-destructive rounded-lg p-6 bg-destructive/10">
              <h2 className="text-xl font-bold text-destructive mb-2">Error</h2>
              <p className="text-destructive/80">{error || "Dashboard not found"}</p>
              <a
                href="/"
                className="mt-4 inline-block text-primary hover:text-primary/80 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-2 py-1"
              >
                ← Back to Dashboards
              </a>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row h-[calc(100vh-65px)] bg-background text-foreground">
      <Sidebar />

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        {/* Header Section */}
        <div className="border-b border-border p-6 bg-background">
          <div className="flex items-start justify-between mb-4">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <a
                  href="/"
                  className="text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-2 py-1"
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
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                </a>
                <h1 className="text-3xl font-bold">{dashboard.title}</h1>
              </div>
              <p className="text-sm text-muted-foreground ml-8">
                {formatDate(dashboard.updatedAt)}
              </p>
              {dashboard.description && (
                <p className="text-zinc-400 ml-8 mt-2">{dashboard.description}</p>
              )}
            </div>
            <div className="flex gap-3">
              <button 
                onClick={handleShareDashboard}
                disabled={isGeneratingShare}
                className="border border-border hover:border-primary text-foreground px-4 py-2 rounded-md transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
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
                >
                  <circle cx="18" cy="5" r="3"></circle>
                  <circle cx="6" cy="12" r="3"></circle>
                  <circle cx="18" cy="19" r="3"></circle>
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                </svg>
                {isGeneratingShare ? "Generating..." : "Share"}
              </button>
            </div>
          </div>
        </div>

        {/* Dashboard Content */}
        <div className="p-6">
          {dashboard.widgets.length === 0 ? (
            <div className="border border-border rounded-lg p-12 text-center bg-card">
              <p className="text-muted-foreground">This dashboard has no widgets yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-12 gap-3" style={{ gridAutoRows: "120px" }}>
              {dashboard.widgets.map((widget) => {
                let parsedData: any[] = [];
                let size = { colSpan: 6, rowSpan: 4 };
                
                try {
                  parsedData = JSON.parse(widget.result);
                } catch {
                  console.error("Failed to parse widget result:", widget.id);
                }

                try {
                  size = JSON.parse(widget.size);
                } catch {
                  console.error("Failed to parse widget size:", widget.id);
                }

                return (
                  <div
                    key={widget.id}
                    className="border border-border rounded-lg bg-card/50 p-4 flex flex-col overflow-hidden shadow-sm hover:shadow-md transition-shadow duration-200"
                    style={{
                      gridColumn: `span ${size.colSpan || 6}`,
                      gridRow: `span ${size.rowSpan || 4}`,
                    }}
                  >
                    <h3 className="font-bold text-sm mb-2 shrink-0">{widget.title || "Untitled Widget"}</h3>
                    
                    <div className="flex-1 overflow-auto">
                      {widget.visualizationType === "table" && (
                        <div className="border border-border rounded-lg overflow-hidden h-full flex flex-col bg-card shadow-sm">
                          <div className="flex-1 min-h-0 overflow-auto">
                            {renderTable(parsedData)}
                          </div>
                        </div>
                      )}

                      {widget.visualizationType === "bar_chart" && (
                        <div className="border border-border rounded-lg p-2 h-full flex flex-col bg-card shadow-sm">
                          <div className="bg-muted/30 rounded p-2 flex-1 min-h-0">
                            {(() => {
                              try {
                                const chartData = prepareChartData(parsedData, "bar");
                                return (
                                  <div className="h-full w-full">
                                    <Bar
                                      data={chartData}
                                      options={getBarChartOptions()}
                                    />
                                  </div>
                                );
                              } catch (e) {
                                console.error("Bar chart error:", e);
                                return <p className="text-zinc-500 text-center py-8">Unable to render chart</p>;
                              }
                            })()}
                          </div>
                        </div>
                      )}

                      {widget.visualizationType === "pie_chart" && (
                        <div className="border border-border rounded-lg p-2 h-full flex flex-col bg-card shadow-sm">
                          <div className="bg-muted/30 rounded p-2 flex-1 min-h-0 flex items-center justify-center">
                            {(() => {
                              try {
                                const chartData = prepareChartData(parsedData, "pie");
                                return (
                                  <div className="h-full w-full flex items-center justify-center">
                                    <Pie
                                      data={chartData}
                                      options={getPieChartOptions()}
                                    />
                                  </div>
                                );
                              } catch {
                                return <p className="text-zinc-500 text-center py-8">Unable to render chart</p>;
                              }
                            })()}
                          </div>
                        </div>
                      )}

                      {widget.visualizationType === "text" && (
                        <div className="text-zinc-400 leading-relaxed">
                          {widget.result}
                        </div>
                      )}
                    </div>

                    {/* Notes section */}
                    {widget.notes && widget.notes.trim() && (
                      <div className="shrink-0 mt-1 border-t border-border pt-1">
                        <p className="text-[10px] text-zinc-400 whitespace-pre-wrap">{widget.notes}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Share Modal */}
      {showShareModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-lg p-6 max-w-lg w-full shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold">Share Dashboard</h3>
              <button
                onClick={() => setShowShareModal(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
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
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Share this view-only link with others. Anyone with this link can view your dashboard.
            </p>
            <div className="flex items-center gap-2 mb-4">
              <input
                type="text"
                value={shareUrl}
                readOnly
                className="flex-1 bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
              />
              <button
                onClick={copyShareLink}
                className="bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2"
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
                >
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
                  <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
                </svg>
                Copy
              </button>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setShowShareModal(false)}
                className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
