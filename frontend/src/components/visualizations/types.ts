export interface AnimationStep {
  data: number[];
  highlights: number[];
  compared?: [number, number];
  swapped?: [number, number];
  sorted?: number[];
  activeNodes?: string[];
  activeEdges?: string[];
  visitedNodes?: string[];
  listNodes?: ListNodeModel[];
  treeNodes?: TreeNodeModel[];
  graphNodes?: GraphNodeModel[];
  graphEdges?: GraphEdgeModel[];
  codeLine: number;
  description: string;
  variables?: Record<string, string>;
}

export interface ListNodeModel {
  id: string;
  value: number;
  nextId?: string;
}

export interface TreeNodeModel {
  id: string;
  value: number;
  leftId?: string;
  rightId?: string;
  x: number;
  y: number;
}

export interface GraphNodeModel {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface GraphEdgeModel {
  id: string;
  from: string;
  to: string;
}

export interface SortAlgorithm {
  name: string;
  nameZh: string;
  code: string[];
  generateSteps(input: number[]): AnimationStep[];
}
