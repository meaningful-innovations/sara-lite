"use client";

// Get theme-aware colors from CSS variables
function getThemeColors() {
  if (typeof window === "undefined") {
    // Default dark theme colors for SSR
    return {
      foreground: "#ededed",
      mutedForeground: "#a1a1aa",
      border: "#27272a",
      background: "#000000",
      card: "#18181b",
    };
  }

  const root = document.documentElement;
  const computedStyle = getComputedStyle(root);
  
  return {
    foreground: computedStyle.getPropertyValue("--foreground").trim() || "#ededed",
    mutedForeground: computedStyle.getPropertyValue("--muted-foreground").trim() || "#a1a1aa",
    border: computedStyle.getPropertyValue("--border").trim() || "#27272a",
    background: computedStyle.getPropertyValue("--background").trim() || "#000000",
    card: computedStyle.getPropertyValue("--card").trim() || "#18181b",
    primary: computedStyle.getPropertyValue("--primary").trim() || "#22c55e",
  };
}

// Modern color palette with gradients
export const chartColors = {
  primary: [
    "rgba(34, 197, 94, 0.8)",   // green
    "rgba(59, 130, 246, 0.8)",  // blue
    "rgba(168, 85, 247, 0.8)",  // purple
    "rgba(249, 115, 22, 0.8)",  // orange
    "rgba(236, 72, 153, 0.8)",  // pink
    "rgba(14, 165, 233, 0.8)",  // sky
    "rgba(234, 179, 8, 0.8)",   // yellow
    "rgba(239, 68, 68, 0.8)",   // red
  ],
  gradients: [
    "linear-gradient(135deg, rgba(34, 197, 94, 0.8) 0%, rgba(16, 185, 129, 0.8) 100%)",
    "linear-gradient(135deg, rgba(59, 130, 246, 0.8) 0%, rgba(37, 99, 235, 0.8) 100%)",
    "linear-gradient(135deg, rgba(168, 85, 247, 0.8) 0%, rgba(139, 92, 246, 0.8) 100%)",
    "linear-gradient(135deg, rgba(249, 115, 22, 0.8) 0%, rgba(245, 158, 11, 0.8) 100%)",
  ],
};

export function getBarChartOptions() {
  const colors = getThemeColors();
  
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index' as const,
      intersect: false,
    },
    animation: {
      duration: 1000,
      easing: "easeInOutQuart" as const,
    },
    plugins: {
      legend: {
        display: true,
        position: "top" as const,
        labels: {
          color: colors.foreground,
          font: {
            size: 12,
            weight: "normal" as const,
          },
          padding: 15,
          usePointStyle: true,
        },
      },
      title: {
        display: false,
      },
      tooltip: {
        enabled: true,
        backgroundColor: 'rgba(0, 0, 0, 0.9)',
        titleColor: '#ffffff',
        bodyColor: '#ffffff',
        borderColor: colors.border,
        borderWidth: 1,
        padding: 12,
        displayColors: true,
        callbacks: {
          label: function(context: any) {
            let label = context.dataset.label || '';
            if (label) {
              label += ': ';
            }
            if (context.parsed.y !== null) {
              label += context.parsed.y.toLocaleString('en-US', {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2
              });
            }
            return label;
          }
        }
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        ticks: {
          color: colors.mutedForeground,
          font: {
            size: 11,
          },
          callback: function(value: any) {
            return value.toLocaleString();
          },
        },
        grid: {
          color: colors.border,
          drawBorder: false,
        },
      },
      x: {
        ticks: {
          color: colors.mutedForeground,
          font: {
            size: 11,
          },
          maxRotation: 45,
          minRotation: 0,
        },
        grid: {
          color: colors.border,
          drawBorder: false,
        },
      },
    },
  };
}

export function getPieChartOptions() {
  const colors = getThemeColors();
  
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'nearest' as const,
      intersect: true,
    },
    animation: {
      animateRotate: true,
      animateScale: true,
      duration: 1000,
      easing: "easeInOutQuart" as const,
    },
    plugins: {
      legend: {
        display: true,
        position: "right" as const,
        labels: {
          color: colors.foreground,
          font: {
            size: 12,
            weight: "normal" as const,
          },
          padding: 15,
          usePointStyle: true,
        },
      },
      tooltip: {
        enabled: true,
        backgroundColor: 'rgba(0, 0, 0, 0.9)',
        titleColor: '#ffffff',
        bodyColor: '#ffffff',
        borderColor: colors.border,
        borderWidth: 1,
        padding: 12,
        displayColors: true,
        callbacks: {
          label: function(context: any) {
            const label = context.label || '';
            const value = context.parsed;
            const total = context.chart.data.datasets[0].data.reduce((a: number, b: number) => a + b, 0);
            const percentage = ((value / total) * 100).toFixed(1);
            
            const formattedValue = value.toLocaleString('en-US', {
              minimumFractionDigits: 0,
              maximumFractionDigits: 2
            });
            
            return `${label}: ${formattedValue} (${percentage}%)`;
          }
        }
      },
    },
  };
}

