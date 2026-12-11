import type { AnimationStep, GraphEdgeModel, GraphNodeModel } from "../types";

export type GraphOperation = "bfs" | "dfs";

const GRAPH_CODE: Record<GraphOperation, string[]> = {
  bfs: [
    "queue = [start]",
    "mark start visited",
    "while queue is not empty",
    "  node = queue.shift()",
    "  push unvisited neighbors",
    "return visit order",
  ],
  dfs: [
    "visit(node)",
    "mark node visited",
    "for neighbor in node.neighbors",
    "  if neighbor not visited",
    "    visit(neighbor)",
    "return visit order",
  ],
};

const DEFAULT_NODES: GraphNodeModel[] = [
  { id: "A", label: "A", x: 95, y: 80 },
  { id: "B", label: "B", x: 235, y: 48 },
  { id: "C", label: "C", x: 235, y: 150 },
  { id: "D", label: "D", x: 385, y: 78 },
  { id: "E", label: "E", x: 520, y: 138 },
  { id: "F", label: "F", x: 520, y: 42 },
];

const DEFAULT_EDGES: GraphEdgeModel[] = [
  { id: "A-B", from: "A", to: "B" },
  { id: "A-C", from: "A", to: "C" },
  { id: "B-D", from: "B", to: "D" },
  { id: "C-D", from: "C", to: "D" },
  { id: "D-E", from: "D", to: "E" },
  { id: "D-F", from: "D", to: "F" },
  { id: "E-F", from: "E", to: "F" },
];

export function getGraphCode(operation: GraphOperation) {
  return GRAPH_CODE[operation];
}

function edgeId(from: string, to: string) {
  return DEFAULT_EDGES.find((edge) => edge.from === from && edge.to === to)?.id
    ?? DEFAULT_EDGES.find((edge) => edge.from === to && edge.to === from)?.id;
}

function buildAdjacency() {
  const adjacency = new Map<string, string[]>();
  DEFAULT_NODES.forEach((node) => adjacency.set(node.id, []));
  DEFAULT_EDGES.forEach((edge) => {
    adjacency.get(edge.from)?.push(edge.to);
    adjacency.get(edge.to)?.push(edge.from);
  });
  return adjacency;
}

function step(
  description: string,
  codeLine: number,
  extras: Partial<AnimationStep> = {}
): AnimationStep {
  return {
    data: [],
    highlights: [],
    graphNodes: DEFAULT_NODES,
    graphEdges: DEFAULT_EDGES,
    codeLine,
    description,
    ...extras,
  };
}

export function generateGraphSteps(operation: GraphOperation): AnimationStep[] {
  const adjacency = buildAdjacency();

  if (operation === "bfs") {
    const queue = ["A"];
    const visited = new Set<string>(["A"]);
    const order: string[] = [];
    const steps: AnimationStep[] = [
      step("从节点 A 开始，将 A 放入队列。", 1, { activeNodes: ["A"], variables: { queue: "A" } }),
      step("标记起点 A 为已访问。", 2, { activeNodes: ["A"], visitedNodes: ["A"], variables: { visited: "A" } }),
    ];

    while (queue.length > 0) {
      const node = queue.shift() as string;
      order.push(node);
      steps.push(
        step(`队首节点 ${node} 出队并处理。`, 4, {
          activeNodes: [node],
          visitedNodes: [...visited],
          variables: { queue: queue.join(", ") || "empty", order: order.join(" -> ") },
        })
      );
      for (const neighbor of adjacency.get(node) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
          steps.push(
            step(`发现未访问邻居 ${neighbor}，加入队列。`, 5, {
              activeNodes: [neighbor],
              activeEdges: edgeId(node, neighbor) ? [edgeId(node, neighbor) as string] : [],
              visitedNodes: [...visited],
              variables: { queue: queue.join(", "), order: order.join(" -> ") },
            })
          );
        }
      }
    }
    steps.push(step(`BFS 遍历完成：${order.join(" -> ")}。`, 6, { visitedNodes: order, variables: { order: order.join(" -> ") } }));
    return steps;
  }

  const visited = new Set<string>();
  const order: string[] = [];
  const steps: AnimationStep[] = [step("从节点 A 开始递归 DFS。", 1, { activeNodes: ["A"] })];

  function dfs(node: string, from?: string) {
    visited.add(node);
    order.push(node);
    steps.push(
      step(`访问节点 ${node}，进入递归调用。`, 2, {
        activeNodes: [node],
        activeEdges: from && edgeId(from, node) ? [edgeId(from, node) as string] : [],
        visitedNodes: [...visited],
        variables: { order: order.join(" -> ") },
      })
    );

    for (const neighbor of adjacency.get(node) ?? []) {
      steps.push(
        step(`检查 ${node} 的邻居 ${neighbor}。`, 3, {
          activeNodes: [node, neighbor],
          activeEdges: edgeId(node, neighbor) ? [edgeId(node, neighbor) as string] : [],
          visitedNodes: [...visited],
          variables: { current: node, neighbor },
        })
      );
      if (!visited.has(neighbor)) {
        dfs(neighbor, node);
      }
    }
  }

  dfs("A");
  steps.push(step(`DFS 遍历完成：${order.join(" -> ")}。`, 6, { visitedNodes: order, variables: { order: order.join(" -> ") } }));
  return steps;
}

interface Props {
  step: AnimationStep;
}

export function GraphVisualizer({ step: currentStep }: Props) {
  const nodes = currentStep.graphNodes ?? DEFAULT_NODES;
  const edges = currentStep.graphEdges ?? DEFAULT_EDGES;
  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  return (
    <div className="flex h-full min-h-[14rem] items-center overflow-x-auto">
      <svg className="h-full w-full min-h-[14rem] min-w-[640px]" preserveAspectRatio="xMidYMid meet" role="img" viewBox="0 0 640 260">
        {edges.map((edge) => {
          const from = nodeById.get(edge.from);
          const to = nodeById.get(edge.to);
          if (!from || !to) return null;
          const active = currentStep.activeEdges?.includes(edge.id) ?? false;
          const visitedNodes = currentStep.visitedNodes ?? [];
          const visited = visitedNodes.includes(edge.from) && visitedNodes.includes(edge.to);
          const edgeClassName = ["viz-edge viz-edge-draw", active ? "viz-edge-active" : ""]
            .filter(Boolean)
            .join(" ");
          return (
            <line
              className={edgeClassName}
              key={edge.id}
              stroke={active ? "#f97316" : visited ? "#22c55e" : "#94a3b8"}
              strokeWidth={active ? "4" : "2"}
              x1={from.x}
              x2={to.x}
              y1={from.y}
              y2={to.y}
            />
          );
        })}
        {nodes.map((node) => {
          const active = currentStep.activeNodes?.includes(node.id) ?? false;
          const visited = currentStep.visitedNodes?.includes(node.id) ?? false;
          const fill = active ? "#f97316" : visited ? "#22c55e" : "#e0f2fe";
          const stroke = active ? "#ea580c" : visited ? "#16a34a" : "#0ea5e9";
          const nodeClassName = [
            "viz-node viz-node-enter",
            active ? "viz-node-active" : "",
            visited ? "viz-node-visited" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <g className={nodeClassName} key={node.id}>
              <circle className="viz-node" cx={node.x} cy={node.y} fill={fill} r="27" stroke={stroke} strokeWidth="2.5" />
              <text fill={active ? "#fff" : "#0f172a"} fontSize="17" fontWeight="700" textAnchor="middle" x={node.x} y={node.y + 6}>
                {node.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
