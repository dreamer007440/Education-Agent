import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
import { RESOURCE_TYPE_CONFIG, RESOURCE_TYPES } from "../resourceTypeLabels";

const TYPE_COLORS: Record<string, string> = {
  lesson_note: "#3b82f6",
  exercise: "#22c55e",
  mindmap: "#a855f7",
  reading: "#f97316",
  code_case: "#06b6d4",
  quiz: "#ef4444",
  ppt_outline: "#eab308",
  practice_project: "#ec4899",
};

interface ResourceTypePieChartProps {
  data: Record<string, number>;
}

export function ResourceTypePieChart({ data }: ResourceTypePieChartProps) {
  const chartData = RESOURCE_TYPES
    .filter((type) => (data[type] ?? 0) > 0)
    .map((type) => ({
      name: RESOURCE_TYPE_CONFIG[type]?.label ?? type,
      value: data[type] ?? 0,
      emoji: RESOURCE_TYPE_CONFIG[type]?.label ?? "",
    }));

  if (chartData.length === 0) {
    return (
      <div className="flex h-[300px] items-center justify-center text-slate-400">
        暂无资源数据
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          paddingAngle={2}
          dataKey="value"
          label={({ name, percent }: { name?: string; percent?: number }) => `${name ?? ''} ${((percent ?? 0) * 100).toFixed(0)}%`}
        >
          {chartData.map((entry, index) => {
            const type = RESOURCE_TYPES.find(
              (t) => RESOURCE_TYPE_CONFIG[t]?.label === entry.name
            );
            return (
              <Cell
                key={`cell-${index}`}
                fill={TYPE_COLORS[type ?? ""] ?? "#94a3b8"}
                stroke="white"
                strokeWidth={2}
              />
            );
          })}
        </Pie>
        <Tooltip
          formatter={(value, name) => [`${value} 个`, name]}
          contentStyle={{
            borderRadius: "12px",
            border: "1px solid #e2e8f0",
            boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
          }}
        />
        <Legend
          formatter={(value: string) => (
            <span className="text-sm text-slate-700">{value}</span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
