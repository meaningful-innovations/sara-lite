"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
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
import { getBarChartOptions, getPieChartOptions, chartColors } from "@/app/lib/chartConfig";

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

interface Widget {
  id: string;
  title: string;
  query: string;
  result: string;
  visualizationType: string;
  size: string;
  notes?: string | null;
}

interface Dashboard {
  id: string;
  title: string;
  description: string | null;
  widgets: Widget[];
  createdAt: string;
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

export default function SharedDashboard() {
  const params = useParams();
  const token = params.token as string;
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function fetchDashboard() {
      try {
        const response = await fetch(`/api/shared/${token}`);
        if (!response.ok) {
          throw new Error("Dashboard not found or not shared");
        }
        const data = await response.json();
        setDashboard(data.dashboard);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load dashboard");
      } finally {
        setLoading(false);
      }
    }

    fetchDashboard();
  }, [token]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <div className="text-center">
          <div className="mb-4 text-2xl">Loading dashboard...</div>
        </div>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <div className="text-center">
          <div className="border border-destructive rounded-lg p-6 bg-destructive/10">
            <h2 className="text-xl font-bold text-destructive mb-2">Error</h2>
            <p className="text-destructive/80">{error || "Dashboard not found"}</p>
            <a
              href="/"
              className="mt-4 inline-block text-primary hover:text-primary/80 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background rounded px-2 py-1"
            >
              Go to homepage
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground p-8">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8 border-b border-border pb-6">
          <h1 className="text-4xl font-bold mb-2">{dashboard.title}</h1>
          {dashboard.description && (
            <p className="text-muted-foreground mt-2">{dashboard.description}</p>
          )}
          <p className="text-xs text-muted-foreground mt-2">
            Shared Dashboard • View Only
          </p>
        </div>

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
                      <div className="flex-1 min-h-0 overflow-auto overflow-x-auto">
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
                            return <p className="text-muted-foreground text-center py-8">Unable to render chart</p>;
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
                            return <p className="text-muted-foreground text-center py-8">Unable to render chart</p>;
                          }
                        })()}
                      </div>
                    </div>
                  )}

                  {widget.visualizationType === "text" && (
                    <div className="text-muted-foreground leading-relaxed">
                      {widget.result}
                    </div>
                  )}
                </div>

                {/* Notes section */}
                {widget.notes && widget.notes.trim() && (
                  <div className="shrink-0 mt-1 border-t border-border pt-1">
                    <p className="text-[10px] text-muted-foreground whitespace-pre-wrap">{widget.notes}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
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
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead className="sticky top-0 z-20">
            <tr className="border-b border-border bg-muted">
              {columns.map((col) => (
                <th key={col} className="text-left p-2.5 font-medium text-xs text-foreground bg-muted">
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
      </div>
      {data.length > maxRows && (
        <div className="p-2 text-xs text-muted-foreground text-center bg-muted border-t border-border">
          Showing {maxRows} of {data.length} rows
        </div>
      )}
    </>
  );
}

