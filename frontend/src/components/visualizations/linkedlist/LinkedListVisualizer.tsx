import type { AnimationStep, ListNodeModel } from "../types";

export type LinkedListOperation = "find" | "insert" | "delete";

const OPERATION_CODE: Record<LinkedListOperation, string[]> = {
  find: [
    "current = head",
    "while current != null",
    "  if current.value == target return current",
    "  current = current.next",
    "return not found",
  ],
  insert: [
    "newNode = Node(value)",
    "move to insert position",
    "newNode.next = current.next",
    "current.next = newNode",
    "return head",
  ],
  delete: [
    "move prev to node before target",
    "target = prev.next",
    "prev.next = target.next",
    "release target",
    "return head",
  ],
};

export function getLinkedListCode(operation: LinkedListOperation) {
  return OPERATION_CODE[operation];
}

function toNodes(values: number[]): ListNodeModel[] {
  return values.map((value, index) => ({
    id: `node-${index}-${value}`,
    value,
    nextId: index < values.length - 1 ? `node-${index + 1}-${values[index + 1]}` : undefined,
  }));
}

function step(
  listNodes: ListNodeModel[],
  description: string,
  codeLine: number,
  extras: Partial<AnimationStep> = {}
): AnimationStep {
  return {
    data: listNodes.map((node) => node.value),
    highlights: [],
    listNodes,
    codeLine,
    description,
    ...extras,
  };
}

export function generateLinkedListSteps(values: number[], operation: LinkedListOperation): AnimationStep[] {
  const safeValues = values.length > 0 ? values.slice(0, 7) : [12, 25, 37, 48];
  const steps: AnimationStep[] = [];

  if (operation === "find") {
    const targetIndex = Math.min(2, safeValues.length - 1);
    const target = safeValues[targetIndex];
    const nodes = toNodes(safeValues);
    steps.push(step(nodes, `从头节点开始查找目标值 ${target}。`, 1, { variables: { target: String(target) } }));
    for (let index = 0; index < nodes.length; index += 1) {
      steps.push(
        step(nodes, `访问节点 ${nodes[index].value}。`, 2, {
          activeNodes: [nodes[index].id],
          visitedNodes: nodes.slice(0, index).map((node) => node.id),
          variables: { current: nodes[index].value.toString(), target: String(target) },
        })
      );
      if (index === targetIndex) {
        steps.push(
          step(nodes, `找到目标值 ${target}。`, 3, {
            activeNodes: [nodes[index].id],
            visitedNodes: nodes.slice(0, index + 1).map((node) => node.id),
            variables: { current: nodes[index].value.toString(), target: String(target) },
          })
        );
        break;
      }
    }
    return steps;
  }

  if (operation === "insert") {
    const insertIndex = Math.min(2, safeValues.length);
    const insertValue = 42;
    const beforeNodes = toNodes(safeValues);
    steps.push(step(beforeNodes, `准备在位置 ${insertIndex} 插入新节点 ${insertValue}。`, 1, { variables: { value: String(insertValue), index: String(insertIndex) } }));
    steps.push(
      step(beforeNodes, `定位到插入位置前驱节点。`, 2, {
        activeNodes: beforeNodes[insertIndex - 1] ? [beforeNodes[insertIndex - 1].id] : [],
        visitedNodes: beforeNodes.slice(0, insertIndex).map((node) => node.id),
        variables: { prev: beforeNodes[insertIndex - 1]?.value.toString() ?? "head" },
      })
    );
    const afterNodes = toNodes([...safeValues.slice(0, insertIndex), insertValue, ...safeValues.slice(insertIndex)]);
    steps.push(
      step(afterNodes, `新节点指向原来的后继节点。`, 3, {
        activeNodes: [afterNodes[insertIndex].id],
        variables: { newNode: String(insertValue), next: afterNodes[insertIndex + 1]?.value.toString() ?? "null" },
      })
    );
    steps.push(
      step(afterNodes, `前驱节点指向新节点，插入完成。`, 4, {
        activeNodes: [afterNodes[insertIndex].id],
        visitedNodes: afterNodes.map((node) => node.id),
      })
    );
    return steps;
  }

  const deleteIndex = Math.min(2, safeValues.length - 1);
  const beforeNodes = toNodes(safeValues);
  steps.push(step(beforeNodes, `准备删除位置 ${deleteIndex} 的节点。`, 1, { variables: { index: String(deleteIndex) } }));
  steps.push(
    step(beforeNodes, `定位删除节点的前驱。`, 2, {
      activeNodes: beforeNodes[deleteIndex - 1] ? [beforeNodes[deleteIndex - 1].id] : [beforeNodes[0].id],
      visitedNodes: beforeNodes.slice(0, deleteIndex).map((node) => node.id),
    })
  );
  steps.push(
    step(beforeNodes, `标记待删除节点 ${beforeNodes[deleteIndex].value}。`, 3, {
      activeNodes: [beforeNodes[deleteIndex].id],
      variables: { target: String(beforeNodes[deleteIndex].value) },
    })
  );
  const afterNodes = toNodes(safeValues.filter((_, index) => index !== deleteIndex));
  steps.push(step(afterNodes, `前驱直接连接到后继，删除完成。`, 4, { visitedNodes: afterNodes.map((node) => node.id) }));
  return steps;
}

interface Props {
  step: AnimationStep;
}

export function LinkedListVisualizer({ step: currentStep }: Props) {
  const nodes = currentStep.listNodes ?? [];

  return (
    <div className="flex h-full min-h-[14rem] items-center overflow-x-auto">
      <svg className="h-full w-full min-h-[14rem] min-w-[720px]" preserveAspectRatio="xMidYMid meet" role="img" viewBox="0 0 720 210">
        <text fill="#64748b" fontSize="13" x="24" y="32">head</text>
        <line className="viz-edge viz-edge-draw" stroke="#94a3b8" strokeDasharray="5 5" strokeWidth="2" x1="62" x2="92" y1="28" y2="78" />
        {nodes.map((node, index) => {
          const x = 100 + index * 92;
          const isActive = currentStep.activeNodes?.includes(node.id) ?? false;
          const isVisited = currentStep.visitedNodes?.includes(node.id) ?? false;
          const nextIsActive = node.nextId ? currentStep.activeNodes?.includes(node.nextId) ?? false : false;
          const fill = isActive ? "#f97316" : isVisited ? "#22c55e" : "#e0f2fe";
          const stroke = isActive ? "#ea580c" : isVisited ? "#16a34a" : "#0ea5e9";
          const nodeClassName = [
            "viz-node viz-node-enter",
            isActive ? "viz-node-active" : "",
            isVisited ? "viz-node-visited" : "",
          ]
            .filter(Boolean)
            .join(" ");
          const edgeClassName = ["viz-edge viz-edge-draw", isActive || nextIsActive ? "viz-edge-active" : ""]
            .filter(Boolean)
            .join(" ");

          return (
            <g className={nodeClassName} key={node.id}>
              <rect className="viz-node" fill={fill} height="54" rx="16" stroke={stroke} strokeWidth="2" width="68" x={x} y="60" />
              <text fill={isActive ? "#fff" : "#0f172a"} fontSize="18" fontWeight="700" textAnchor="middle" x={x + 34} y="94">
                {node.value}
              </text>
              <text fill="#94a3b8" fontSize="11" textAnchor="middle" x={x + 34} y="134">node {index}</text>
              {node.nextId ? (
                <g>
                  <line className={edgeClassName} markerEnd="url(#linked-list-arrow)" stroke={isActive || nextIsActive ? "#f97316" : "#38bdf8"} strokeWidth={isActive || nextIsActive ? "3.5" : "2.5"} x1={x + 70} x2={x + 89} y1="87" y2="87" />
                </g>
              ) : (
                <text fill="#94a3b8" fontSize="12" textAnchor="middle" x={x + 86} y="91">null</text>
              )}
            </g>
          );
        })}
        <defs>
          <marker id="linked-list-arrow" markerHeight="8" markerWidth="8" orient="auto" refX="6" refY="4">
            <path d="M0,0 L8,4 L0,8 Z" fill="#38bdf8" />
          </marker>
        </defs>
      </svg>
    </div>
  );
}
