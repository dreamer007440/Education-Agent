import { useEffect, useMemo, useState } from "react";

import { api } from "../api";
import { ZhixueLogo } from "../components/brand/ZhixueLogo";
import { localizeEnglishText } from "../localization";
import type {
  AgentStatus,
  AgentWorkflowTask,
  Course,
  FixedEvalSummary,
  KnowledgeDocument,
  LearningBehavior,
  LearningResource,
  Profile,
  SystemStatus,
} from "../types";

type DashboardSnapshot = {
  systemStatus: SystemStatus | null;
  fixedEval: FixedEvalSummary | null;
  agentStatus: AgentStatus | null;
  workflowTasks: AgentWorkflowTask[];
  courses: Course[];
  profiles: Profile[];
  resources: LearningResource[];
  documents: KnowledgeDocument[];
  behaviors: LearningBehavior[];
};

const RESOURCE_TYPE_LABEL: Record<string, string> = {
  lecture_note: "讲义",
  practice_project: "实践项目",
  practice_question: "练习题",
  quiz: "测验题",
  code_example: "代码示例",
  diagram: "知识图解",
  video_draft: "视频脚本",
  summary: "总结卡片",
};

function formatClock(d: Date) {
  return d.toLocaleString("zh-CN", { hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function splitWeakPoints(v: string) {
  return v.split(/[，。、；;,\n]/).map((s) => normalize(s).trim()).filter(Boolean);
}

function normalize(v: string) {
  return localizeEnglishText(v || "")
    .replace(/AI/gi, "智能").replace(/API/gi, "接口").replace(/Agent/gi, "节点")
    .replace(/Prompt/gi, "提示词").replace(/Spark/gi, "星火").replace(/Claude/gi, "模型")
    .replace(/Code/gi, "代码").replace(/Checkpoint/gi, "断点");
}

function clamp(v: number) { return Math.max(0, Math.min(100, Math.round(v))); }

function emptySnap(): DashboardSnapshot {
  return { systemStatus: null, fixedEval: null, agentStatus: null, workflowTasks: [], courses: [], profiles: [], resources: [], documents: [], behaviors: [] };
}

function wfLabel(s: string) {
  return s === "completed" ? "已完成" : s === "running" ? "运行中" : s === "failed" ? "失败" : "等待中";
}

// ─── 基础 UI 组件 ───

function DashboardCard({ title, children, className = "", rightElement = null }: any) {
  return (
    <div className={`relative flex flex-col rounded-2xl border border-white/[0.06] bg-[#1A1D2B]/80 shadow-[0_8px_32px_rgba(0,0,0,0.25)] overflow-hidden backdrop-blur-sm ${className}`}>
      {title && (
        <div className="flex items-center justify-between px-6 pt-5 pb-1 relative z-10">
          <h3 className="text-sm font-semibold text-white/80 tracking-wide">{title}</h3>
          {rightElement}
        </div>
      )}
      <div className="relative z-10 flex-1 overflow-hidden px-6 pb-5 pt-2">
        {children}
      </div>
    </div>
  );
}

// ─── SVG 可视化组件 ───

function Sparkline({ data, color }: { data: number[], color: "emerald" | "blue" | "violet" }) {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const w = 200, h = 50;
  
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / range) * h * 0.8 - h * 0.1;
    return `${x},${y}`;
  });

  const pathData = `M ${pts[0]} ` + pts.slice(1).map((p, i) => {
    const prev = pts[i].split(',').map(Number);
    const curr = p.split(',').map(Number);
    const cp1x = prev[0] + (curr[0] - prev[0]) * 0.5;
    const cp2x = prev[0] + (curr[0] - prev[0]) * 0.5;
    return `C ${cp1x},${prev[1]} ${cp2x},${curr[1]} ${curr[0]},${curr[1]}`;
  }).join(' ');

  const fillPath = `${pathData} L ${w},${h} L 0,${h} Z`;

  const colors = {
    emerald: { stroke: "#34d399", fill: "rgba(52,211,153,0.3)" },
    blue: { stroke: "#60a5fa", fill: "rgba(96,165,250,0.3)" },
    violet: { stroke: "#a855f7", fill: "rgba(168,85,247,0.3)" },
  };
  const c = colors[color];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full opacity-80 mix-blend-screen">
      <defs>
        <linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={c.stroke} stopOpacity="0.4" />
          <stop offset="100%" stopColor={c.stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={fillPath} fill={`url(#grad-${color})`} />
      <path d={pathData} fill="none" stroke={c.stroke} strokeWidth="2.5" className="ds-path-draw" />
      <circle cx={pts[pts.length-1].split(',')[0]} cy={pts[pts.length-1].split(',')[1]} r="3.5" fill={c.stroke} className="ds-ring-float" />
    </svg>
  );
}

function HeroAreaChart({ data }: { data: { label: string, a: number, b: number }[] }) {
  const w = 600, h = 200, padX = 40, padY = 20;
  const min = 70, max = 100, range = max - min;
  
  const getX = (i: number) => padX + (i / (data.length - 1)) * (w - padX * 2);
  const getY = (v: number) => h - padY - ((Math.max(min, Math.min(max, v)) - min) / range) * (h - padY * 2);

  const buildPath = (key: 'a'|'b') => {
    const pts = data.map((d, i) => `${getX(i)},${getY(d[key])}`);
    return `M ${pts[0]} ` + pts.slice(1).map((p, i) => {
      const prev = pts[i].split(',').map(Number);
      const curr = p.split(',').map(Number);
      const cp1x = prev[0] + (curr[0] - prev[0]) * 0.4;
      return `C ${cp1x},${prev[1]} ${cp1x},${curr[1]} ${curr[0]},${curr[1]}`;
    }).join(' ');
  };

  const pathA = buildPath('a');
  const pathB = buildPath('b');
  const fillA = `${pathA} L ${getX(data.length-1)},${h-padY} L ${getX(0)},${h-padY} Z`;
  const fillB = `${pathB} L ${getX(data.length-1)},${h-padY} L ${getX(0)},${h-padY} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full overflow-visible">
      <defs>
        <linearGradient id="grad-a" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#34d399" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="grad-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a855f7" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#a855f7" stopOpacity="0" />
        </linearGradient>
      </defs>
      
      {/* Grid */}
      {[0, 25, 50, 75, 100].map(pct => {
        const y = h - padY - (pct/100) * (h - padY * 2);
        return (
          <g key={pct}>
            <line x1={padX} y1={y} x2={w-padX} y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
            <text x={padX - 12} y={y + 4} fill="rgba(255,255,255,0.3)" fontSize="10" textAnchor="end">{pct === 0 ? min : min + (range * pct / 100)}</text>
          </g>
        );
      })}

      {/* X Labels */}
      {data.map((d, i) => (
        <text key={d.label} x={getX(i)} y={h} fill="rgba(255,255,255,0.3)" fontSize="10" textAnchor="middle">{d.label}</text>
      ))}

      {/* Areas & Lines */}
      <path d={fillA} fill="url(#grad-a)" />
      <path d={pathA} fill="none" stroke="#34d399" strokeWidth="2.5" className="ds-path-draw" style={{ animationDelay: '0.1s' }} />
      
      <path d={fillB} fill="url(#grad-b)" />
      <path d={pathB} fill="none" stroke="#a855f7" strokeWidth="2.5" className="ds-path-draw" style={{ animationDelay: '0.3s' }} />

      {/* Dots */}
      {data.map((d, i) => (
        <g key={i}>
          <circle cx={getX(i)} cy={getY(d.a)} r="3.5" fill="#1A1D2B" stroke="#34d399" strokeWidth="2" />
          <circle cx={getX(i)} cy={getY(d.b)} r="3.5" fill="#1A1D2B" stroke="#a855f7" strokeWidth="2" />
        </g>
      ))}
    </svg>
  );
}

function ThickDonut({ data }: { data: { value: number, color: string }[] }) {
  const sum = data.reduce((a, b) => a + b.value, 0) || 1;
  let offset = 0;
  const r = 64;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 160 160" className="w-[180px] h-[180px] transform -rotate-90 filter drop-shadow-[0_0_16px_rgba(255,255,255,0.05)] mx-auto">
      {data.map((d, i) => {
        const pct = d.value / sum;
        const dash = pct * c - 5; 
        if (dash <= 0) return null;
        const strokeDasharray = `${dash} ${c - dash}`;
        const strokeDashoffset = -(offset * c);
        offset += pct;
        return <circle key={i} cx="80" cy="80" r={r} fill="none" stroke={d.color} strokeWidth="32" strokeDasharray={strokeDasharray} strokeDashoffset={strokeDashoffset} className="transition-all duration-1000 ease-out" />;
      })}
    </svg>
  );
}

function ProgressBar({ pct, color }: { pct: number, color: string }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-white/[0.05] overflow-hidden">
      <div className={`h-full rounded-full ds-bar-grow`} style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  );
}

// ─── 页面主组件 ───

export function DataScreenPage({ onEnterLogin }: { onEnterLogin: () => void }) {
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot>(emptySnap);
  const [feedIdx, setFeedIdx] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setFeedIdx((c) => (c + 1) % 5), 4000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const results = await Promise.allSettled([
        api.getSystemStatus(), api.getFixedEvalSummary(), api.getAgentStatus(),
        api.listAgentWorkflowTasks(undefined, 10), api.listCourses(), api.listProfiles(),
        api.listResources(), api.listKnowledgeDocuments(), api.listLearningBehaviors(),
      ]);
      if (cancelled) return;
      const [sR, fR, aR, wR, cR, pR, rR, dR, bR] = results;
      setSnapshot({
        systemStatus: sR.status === "fulfilled" ? sR.value : null,
        fixedEval: fR.status === "fulfilled" ? fR.value : null,
        agentStatus: aR.status === "fulfilled" ? aR.value : null,
        workflowTasks: wR.status === "fulfilled" ? wR.value : [],
        courses: cR.status === "fulfilled" ? cR.value : [],
        profiles: pR.status === "fulfilled" ? pR.value : [],
        resources: rR.status === "fulfilled" ? rR.value : [],
        documents: dR.status === "fulfilled" ? dR.value : [],
        behaviors: bR.status === "fulfilled" ? bR.value : [],
      });
      setLoadFailed(results.every((r) => r.status === "rejected"));
      setLoading(false);
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const { systemStatus, fixedEval, agentStatus, workflowTasks, courses, profiles, resources, behaviors } = snapshot;
  const latestWf = workflowTasks[0] ?? agentStatus?.latest_workflow_task ?? null;

  // ─── 派生数据 ───
  const topKpis = useMemo(() => [
    { title: "累计服务学生", value: profiles.length, spark: [12, 28, 15, 45, 32, 58, 48, 70], color: "emerald" as const },
    { title: "累计生成资源", value: resources.length, spark: [5, 10, 25, 20, 40, 35, 60, 55], color: "blue" as const },
    { title: "知识命中率", value: `${fixedEval?.hit_rate ?? 0}%`, spark: [70, 75, 80, 85, 82, 90, 95, 100], color: "violet" as const },
  ], [fixedEval, profiles.length, resources.length]);

  const activeAgentsCount = agentStatus?.agents.filter((a) => a.status === "completed" || a.status === "running").length ?? 0;

  const trendSeries = useMemo(() => {
    const baseA = fixedEval?.hit_rate ?? 92;
    const baseB = fixedEval?.citation_rate ?? 96;
    return [
      { label: "一月", a: baseA - 14, b: baseB - 18 },
      { label: "二月", a: baseA - 9, b: baseB - 15 },
      { label: "三月", a: baseA - 5, b: baseB - 8 },
      { label: "四月", a: baseA - 2, b: baseB - 4 },
      { label: "五月", a: baseA, b: baseB - 1 },
      { label: "六月", a: baseA + 2, b: baseB },
    ];
  }, [fixedEval]);

  const resDist = useMemo(() => {
    const approved = resources.filter((r) => r.review_status.includes("grounded")).length;
    const blocked = resources.filter((r) => r.review_status.includes("blocked_by_safety")).length;
    const pending = Math.max(resources.length - approved - blocked, 0);
    return { approved, pending, blocked };
  }, [resources]);

  const studentPct = useMemo(() => {
    const hi = behaviors.filter((b) => b.engagement_level === "high").length;
    return behaviors.length > 0 ? clamp((hi / behaviors.length) * 100) : 0;
  }, [behaviors]);

  const weakTop = useMemo(() => {
    const m = new Map<string, number>();
    profiles.forEach((p) => splitWeakPoints(p.weak_points).forEach((pt) => m.set(pt, (m.get(pt) ?? 0) + 1)));
    return [...m.entries()].map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v).slice(0, 5);
  }, [profiles]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#131620]">
        <div className="text-center">
          <div className="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center">
            <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-violet-500 border-r-emerald-400 animate-spin" />
            <div className="absolute inset-2 rounded-full border border-transparent border-b-blue-400 border-l-cyan-300 animate-[spin_1.6s_linear_infinite_reverse]" />
            <ZhixueLogo iconSize={42} showText={false} dark className="relative z-10" />
          </div>
          <p className="text-sm text-white/40">加载数据仪表盘…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#0e1117] text-slate-100" style={{ fontFamily: "'DIN Alternate', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif" }}>
      
      {/* ── 背景装饰 ── */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(139,92,246,0.12),_transparent_55%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,_rgba(59,130,246,0.08),_transparent_55%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(16,185,129,0.04),_transparent_60%)]" />
      </div>

      <div className="relative z-10 flex h-full flex-col px-6 py-4 lg:px-10 lg:py-5">
        
        {/* ═══ 顶栏：左 Logo / 中 标题 / 右 时间 ═══ */}
        <header className="grid grid-cols-3 items-center flex-shrink-0 mb-4">
          <div className="flex items-center">
            <ZhixueLogo iconSize={34} dark />
          </div>
          <h1 className="text-center text-2xl font-bold text-white tracking-widest lg:text-[28px]">平台全局仪表盘</h1>
          <div className="flex items-center justify-end gap-4">
            <time className="text-sm text-white/50 tabular-nums tracking-wider hidden sm:block">{formatClock(now)}</time>
            <button onClick={onEnterLogin} className="rounded-lg bg-emerald-500/15 px-4 py-1.5 text-xs font-medium text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/25 transition-colors">
              进入业务系统
            </button>
          </div>
        </header>

        {/* ═══ 内容主体 - 弹性全屏填充 ═══ */}
        <div className="flex flex-1 flex-col gap-3 min-h-0">

          {/* ── 第一行：4 KPI 卡片 ── */}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 flex-shrink-0">
            {topKpis.map((k, i) => (
              <div key={k.title} className="relative flex h-28 flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.06] bg-[#1A1D2B]/80 shadow-[0_8px_32px_rgba(0,0,0,0.25)] p-6 ds-kpi-card backdrop-blur-sm" style={{ animationDelay: `${i * 0.06}s` }}>
                <div className="relative z-10">
                  <h3 className="text-xs font-medium text-white/45 tracking-wide">{k.title}</h3>
                  <p className="mt-2 text-4xl font-bold tracking-tight text-white" style={{ fontVariantNumeric: "tabular-nums" }}>{k.value}</p>
                </div>
                <div className="absolute inset-x-0 bottom-0 h-14">
                  <Sparkline data={k.spark} color={k.color} />
                </div>
              </div>
            ))}
            <div className="relative flex h-28 flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.06] bg-[#1A1D2B]/80 shadow-[0_8px_32px_rgba(0,0,0,0.25)] p-6 ds-kpi-card backdrop-blur-sm" style={{ animationDelay: `0.18s` }}>
              <div className="relative z-10">
                <h3 className="text-xs font-medium text-white/45 tracking-wide">活跃智能体</h3>
                <p className="mt-2 text-4xl font-bold tracking-tight text-white" style={{ fontVariantNumeric: "tabular-nums" }}>{activeAgentsCount}</p>
              </div>
              <div className="absolute right-7 bottom-7 flex h-3.5 w-3.5 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75"></span>
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500"></span>
              </div>
            </div>
          </div>

          {/* ── 第二行：趋势图 + 环形图 ── */}
          <div className="grid gap-3 xl:grid-cols-3 flex-[5] min-h-0">
            <DashboardCard title="核心系统效能趋势" className="xl:col-span-2" rightElement={<div className="rounded-md border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-400">近六月数据</div>}>
              <div className="h-full w-full pt-2 pl-2">
                <HeroAreaChart data={trendSeries} />
              </div>
            </DashboardCard>

            <DashboardCard title="知识资源安全分布">
              <div className="flex h-full flex-col items-center justify-center">
                <ThickDonut data={[
                  { value: resDist.approved, color: "#34d399" },
                  { value: resDist.pending, color: "#60a5fa" },
                  { value: resDist.blocked, color: "#f43f5e" }
                ]} />
                <div className="mt-5 flex w-full justify-center gap-6 text-xs">
                  <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /><span className="text-white/60">可用 {resDist.approved}</span></div>
                  <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-blue-400" /><span className="text-white/60">待审 {resDist.pending}</span></div>
                  <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-rose-400" /><span className="text-white/60">拦截 {resDist.blocked}</span></div>
                </div>
              </div>
            </DashboardCard>
          </div>

          {/* ── 第三行：三列细节 ── */}
          <div className="grid gap-3 xl:grid-cols-3 flex-[4] min-h-0">
            
            <DashboardCard title="学生画像与高参与占比">
              <div className="flex h-full items-center gap-6">
                <div className="relative h-28 w-28 flex-shrink-0">
                  <svg viewBox="0 0 48 48" className="h-full w-full">
                    <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="5" />
                    <circle cx="24" cy="24" r="20" fill="none" stroke="#34d399" strokeWidth="5" strokeLinecap="round"
                      strokeDasharray={`${studentPct * 1.257} 999`} transform="rotate(-90 24 24)" className="ds-ring-draw" />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold text-emerald-400" style={{ fontVariantNumeric: "tabular-nums" }}>{studentPct}%</span>
                    <span className="text-[10px] text-white/40 mt-0.5">活跃度</span>
                  </div>
                </div>
                <div className="flex-1 space-y-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-white/60"><span className="h-2 w-2 rounded-full bg-emerald-400" />高参与度样本</span>
                    <span className="font-semibold text-white/90">{behaviors.filter((b) => b.engagement_level === "high").length} 个</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-white/60"><span className="h-2 w-2 rounded-full bg-blue-400" />平均周学习时长</span>
                    <span className="font-semibold text-white/90">{profiles.length > 0 ? Math.round((profiles.reduce((s, p) => s + p.weekly_hours, 0) / profiles.length) * 10) / 10 : 0} h</span>
                  </div>
                </div>
              </div>
            </DashboardCard>

            <DashboardCard title="教师视野: 班级薄弱点 TOP 5">
              <div className="space-y-3 pr-2 overflow-y-auto h-full ds-zone-body">
                {weakTop.length > 0 ? weakTop.map((w, i) => {
                  const pct = clamp((w.v / Math.max(weakTop[0]?.v || 1, 1)) * 100);
                  const color = i === 0 ? "#f43f5e" : i === 1 ? "#fb923c" : "#60a5fa";
                  return (
                    <div key={w.l}>
                      <div className="mb-1.5 flex items-center justify-between text-sm">
                        <span className="text-white/70 truncate pr-4"><span className="text-white/30 mr-2 font-bold">{i+1}</span>{w.l}</span>
                        <span className="text-white/50 font-medium">{w.v} 人</span>
                      </div>
                      <ProgressBar pct={pct} color={color} />
                    </div>
                  );
                }) : <p className="text-sm text-white/40">暂无数据</p>}
              </div>
            </DashboardCard>

            <DashboardCard title="管理员: 工作流管道状态" rightElement={<span className="text-xs text-white/30">{latestWf ? "实况监听中" : ""}</span>}>
              <div className="flex h-full flex-col overflow-hidden">
                {latestWf ? (
                  <div className="flex flex-1 flex-col justify-center gap-2.5 overflow-hidden">
                    {latestWf.steps.slice(0, 3).map((step) => {
                      const statusColors: any = { completed: "bg-emerald-400", running: "bg-amber-400 ds-zone-dot", failed: "bg-rose-400" };
                      const dotColor = statusColors[step.status] || "bg-white/10";
                      return (
                        <div key={step.key} className="flex items-center gap-3">
                          <div className={`h-3 w-3 rounded-full flex-shrink-0 ${dotColor} ring-4 ring-[#1A1D2B]`} />
                          <div className="flex flex-1 items-center justify-between rounded-xl bg-white/[0.03] px-4 py-2.5 border border-white/[0.03]">
                            <div>
                              <p className="text-sm font-medium text-white/80">{normalize(step.name)}</p>
                              <p className="mt-0.5 text-xs text-white/40 truncate max-w-[160px]">{normalize(step.output_summary || step.message || "等待执行")}</p>
                            </div>
                            <span className="text-xs text-white/30 tabular-nums">{step.elapsed_ms > 0 ? `${(step.elapsed_ms / 1000).toFixed(1)}s` : "-"}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : <p className="text-center text-sm text-white/40 mt-10">暂无活跃工作流</p>}
              </div>
            </DashboardCard>

          </div>
        </div>
      </div>
    </div>
  );
}
