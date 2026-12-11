import { useRef } from "react";

import type { AnimationStep, TreeNodeModel } from "../types";

export type BinaryTreeOperation = "insert" | "find" | "delete" | "preorder" | "inorder" | "postorder";

const OPERATION_CODE: Record<BinaryTreeOperation, string[]> = {
  insert: [
    "if root is null create node",
    "compare value with current.value",
    "go left when value is smaller",
    "go right when value is larger",
    "attach new node",
  ],
  find: [
    "current = root",
    "while current != null",
    "  compare target with current.value",
    "  move left or right",
    "return matched node",
  ],
  delete: [
    "find target node",
    "if leaf remove directly",
    "if one child connect child to parent",
    "if two children find successor",
    "replace and relink",
  ],
  preorder: ["visit root", "traverse left subtree", "traverse right subtree", "finish traversal"],
  inorder: ["traverse left subtree", "visit root", "traverse right subtree", "finish traversal"],
  postorder: ["traverse left subtree", "traverse right subtree", "visit root", "finish traversal"],
};

type InternalNode = {
  value: number;
  id: string;
  left?: InternalNode;
  right?: InternalNode;
};

export function getBinaryTreeCode(operation: BinaryTreeOperation) {
  return OPERATION_CODE[operation];
}

function createNode(value: number): InternalNode {
  return { id: `tree-${value}`, value };
}

function insertNode(root: InternalNode | undefined, value: number): InternalNode {
  if (!root) return createNode(value);
  if (value < root.value) {
    root.left = insertNode(root.left, value);
  } else if (value > root.value) {
    root.right = insertNode(root.right, value);
  }
  return root;
}

function buildTree(values: number[]) {
  return values.reduce<InternalNode | undefined>((root, value) => insertNode(root, value), undefined);
}

function layoutTree(root: InternalNode | undefined) {
  const nodes: TreeNodeModel[] = [];
  let order = 0;

  function visit(node: InternalNode | undefined, depth: number) {
    if (!node) return;
    visit(node.left, depth + 1);
    const x = 70 + order * 92;
    order += 1;
    nodes.push({
      id: node.id,
      value: node.value,
      leftId: node.left?.id,
      rightId: node.right?.id,
      x,
      y: 56 + depth * 76,
    });
    visit(node.right, depth + 1);
  }

  visit(root, 0);
  return nodes;
}

function step(
  treeNodes: TreeNodeModel[],
  description: string,
  codeLine: number,
  extras: Partial<AnimationStep> = {}
): AnimationStep {
  return {
    data: treeNodes.map((node) => node.value),
    highlights: [],
    treeNodes,
    codeLine,
    description,
    ...extras,
  };
}

function pathToValue(root: InternalNode | undefined, target: number) {
  const path: InternalNode[] = [];
  let current = root;
  while (current) {
    path.push(current);
    if (target === current.value) break;
    current = target < current.value ? current.left : current.right;
  }
  return path;
}

function traversalOrder(root: InternalNode | undefined, operation: Extract<BinaryTreeOperation, "preorder" | "inorder" | "postorder">) {
  const order: InternalNode[] = [];

  function walk(node: InternalNode | undefined) {
    if (!node) return;
    if (operation === "preorder") order.push(node);
    walk(node.left);
    if (operation === "inorder") order.push(node);
    walk(node.right);
    if (operation === "postorder") order.push(node);
  }

  walk(root);
  return order;
}

export function generateBinaryTreeSteps(values: number[], operation: BinaryTreeOperation): AnimationStep[] {
  const baseValues = values.length > 0 ? values.slice(0, 7) : [45, 25, 65, 18, 33, 58, 72];
  const root = buildTree(baseValues);
  const nodes = layoutTree(root);

  if (operation === "insert") {
    const value = 40;
    const path = pathToValue(root, value);
    const steps: AnimationStep[] = [step(nodes, `准备向 BST 插入 ${value}。`, 1, { variables: { value: String(value) } })];
    path.forEach((node) => {
      steps.push(
        step(nodes, `比较 ${value} 与当前节点 ${node.value}。`, 2, {
          activeNodes: [node.id],
          visitedNodes: path.filter((item) => item !== node).map((item) => item.id),
          variables: { current: String(node.value), value: String(value) },
        })
      );
    });
    const insertedNodes = layoutTree(buildTree([...baseValues, value]));
    steps.push(step(insertedNodes, `将 ${value} 挂接到合适的空子树位置。`, 5, { activeNodes: [`tree-${value}`] }));
    return steps;
  }

  if (operation === "delete") {
    const target = baseValues[1] ?? baseValues[0];
    const afterNodes = layoutTree(buildTree(baseValues.filter((value) => value !== target)));
    return [
      step(nodes, `准备删除节点 ${target}。`, 1, { variables: { target: String(target) } }),
      step(nodes, `找到目标节点 ${target}。`, 1, { activeNodes: [`tree-${target}`] }),
      step(nodes, `判断节点 ${target} 的子节点情况。`, 3, { activeNodes: [`tree-${target}`] }),
      step(afterNodes, `重新连接子树，删除 ${target} 完成。`, 5, { visitedNodes: afterNodes.map((node) => node.id) }),
    ];
  }

  if (operation === "find") {
    const target = baseValues[baseValues.length - 2] ?? baseValues[0];
    const path = pathToValue(root, target);
    return [
      step(nodes, `从根节点开始查找 ${target}。`, 1, { variables: { target: String(target) } }),
      ...path.map((node, index) =>
        step(nodes, `访问节点 ${node.value}${node.value === target ? "，命中目标" : "，继续沿 BST 方向移动"}。`, node.value === target ? 5 : 3, {
          activeNodes: [node.id],
          visitedNodes: path.slice(0, index).map((item) => item.id),
          variables: { current: String(node.value), target: String(target) },
        })
      ),
    ];
  }

  const order = traversalOrder(root, operation);
  const labelMap: Record<typeof operation, string> = {
    preorder: "前序遍历",
    inorder: "中序遍历",
    postorder: "后序遍历",
  };

  return [
    step(nodes, `${labelMap[operation]} 从根节点开始。`, 1),
    ...order.map((node, index) =>
      step(nodes, `访问节点 ${node.value}，当前序列：${order.slice(0, index + 1).map((item) => item.value).join(" -> ")}。`, operation === "preorder" ? 1 : operation === "inorder" ? 2 : 3, {
        activeNodes: [node.id],
        visitedNodes: order.slice(0, index).map((item) => item.id),
        variables: { result: order.slice(0, index + 1).map((item) => item.value).join(", ") },
      })
    ),
    step(nodes, `${labelMap[operation]} 完成。`, 4, { visitedNodes: order.map((node) => node.id) }),
  ];
}

interface Props {
  step: AnimationStep;
}

export function BinaryTreeVisualizer({ step: currentStep }: Props) {
  const nodes = currentStep.treeNodes ?? [];
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const prevNodeIdsRef = useRef<Set<string>>(new Set());
  const prevNodeIds = prevNodeIdsRef.current;

  const edges = nodes.flatMap((node) =>
    [node.leftId, node.rightId]
      .filter(Boolean)
      .map((childId) => ({ childId: childId as string, isLeft: childId === node.leftId, node }))
  );

  const currentNodeIds = new Set(nodes.map((n) => n.id));
  const newEdgeParentIds = new Set<string>();
  for (const id of currentNodeIds) {
    if (!prevNodeIds.has(id)) {
      const parent = nodes.find((n) => n.leftId === id || n.rightId === id);
      if (parent) {
        newEdgeParentIds.add(`${parent.id}-${id}`);
      }
    }
  }

  prevNodeIdsRef.current = currentNodeIds;

  return (
    <div className="flex h-full min-h-[14rem] items-center overflow-x-auto">
      <svg className="h-full w-full min-h-[14rem] min-w-[740px]" preserveAspectRatio="xMidYMid meet" role="img" viewBox="0 0 740 330">
        <defs>
          <marker id="tree-arrow-orange" markerHeight="8" markerWidth="8" orient="auto" refX="6" refY="4">
            <path d="M0,0 L8,4 L0,8 Z" fill="#f97316" />
          </marker>
          <marker id="tree-arrow-green" markerHeight="8" markerWidth="8" orient="auto" refX="6" refY="4">
            <path d="M0,0 L8,4 L0,8 Z" fill="#22c55e" />
          </marker>
          <marker id="tree-arrow-slate" markerHeight="8" markerWidth="8" orient="auto" refX="6" refY="4">
            <path d="M0,0 L8,4 L0,8 Z" fill="#94a3b8" />
          </marker>
        </defs>
        {edges.map(({ childId, isLeft, node }) => {
          const child = nodeById.get(childId);
          if (!child) return null;

          const activeNodes = currentStep.activeNodes ?? [];
          const visitedNodes = currentStep.visitedNodes ?? [];
          const isActive = activeNodes.includes(node.id) || activeNodes.includes(childId);
          const isVisited = visitedNodes.includes(node.id) && visitedNodes.includes(childId);
          const isNew = newEdgeParentIds.has(`${node.id}-${childId}`);

          const dx = child.x - node.x;
          const dy = child.y - node.y;
          const len = Math.sqrt(dx * dx + dy * dy);
          const shrink = 28;
          const sx = node.x + (dx / len) * shrink;
          const sy = node.y + (dy / len) * shrink;
          const ex = child.x - (dx / len) * shrink;
          const ey = child.y - (dy / len) * shrink;

          const direction = isLeft ? "viz-tree-edge-left" : "viz-tree-edge-right";
          const state = isActive ? "viz-tree-edge-active" : isVisited ? "viz-tree-edge-visited" : "viz-tree-edge-ready";

          const edgeClassName = [
            "viz-tree-edge",
            direction,
            state,
            isNew ? "viz-tree-edge-new" : "",
          ]
            .filter(Boolean)
            .join(" ");

          const strokeColor = isActive ? "#f97316" : isVisited ? "#22c55e" : "#94a3b8";
          const strokeWidth = isActive ? 3.5 : 2;
          const markerEnd = isActive
            ? "url(#tree-arrow-orange)"
            : isVisited
              ? "url(#tree-arrow-green)"
              : "url(#tree-arrow-slate)";

          return (
            <line
              className={edgeClassName}
              key={`${node.id}-${childId}`}
              markerEnd={markerEnd}
              stroke={strokeColor}
              strokeWidth={String(strokeWidth)}
              x1={sx}
              x2={ex}
              y1={sy}
              y2={ey}
            />
          );
        })}
        {nodes.map((node) => {
          const isActive = currentStep.activeNodes?.includes(node.id) ?? false;
          const isVisited = currentStep.visitedNodes?.includes(node.id) ?? false;
          const fill = isActive ? "#f97316" : isVisited ? "#22c55e" : "#e0f2fe";
          const stroke = isActive ? "#ea580c" : isVisited ? "#16a34a" : "#0ea5e9";
          const nodeClassName = [
            "viz-node viz-node-enter",
            isActive ? "viz-node-active" : "",
            isVisited ? "viz-node-visited" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <g className={nodeClassName} key={node.id}>
              <circle className="viz-node" cx={node.x} cy={node.y} fill={fill} r="26" stroke={stroke} strokeWidth="2.5" />
              <text fill={isActive ? "#fff" : "#0f172a"} fontSize="16" fontWeight="700" textAnchor="middle" x={node.x} y={node.y + 5}>
                {node.value}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
