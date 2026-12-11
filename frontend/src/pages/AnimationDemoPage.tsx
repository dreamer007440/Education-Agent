import { useMemo, useState } from "react";

import { AnimationContainer } from "../components/visualizations/AnimationContainer";
import { GraphVisualizer, generateGraphSteps, getGraphCode, type GraphOperation } from "../components/visualizations/graph/GraphVisualizer";
import {
  LinkedListVisualizer,
  generateLinkedListSteps,
  getLinkedListCode,
  type LinkedListOperation,
} from "../components/visualizations/linkedlist/LinkedListVisualizer";
import { SORT_ALGORITHMS } from "../components/visualizations/sorting/algorithms";
import { SortingVisualizer } from "../components/visualizations/sorting/SortingVisualizer";
import {
  BinaryTreeVisualizer,
  generateBinaryTreeSteps,
  getBinaryTreeCode,
  type BinaryTreeOperation,
} from "../components/visualizations/tree/BinaryTreeVisualizer";

type DemoTab = "sorting" | "linkedlist" | "tree" | "graph";

const DEFAULT_INPUT = "45, 25, 65, 18, 33, 58, 72";

const tabs: Array<{ key: DemoTab; label: string; description: string }> = [
  { key: "sorting", label: "排序算法", description: "比较、交换与归位过程的条形图动画" },
  { key: "linkedlist", label: "链表", description: "单链表查找、插入、删除指针变化" },
  { key: "tree", label: "二叉树", description: "BST 操作与递归遍历路径" },
  { key: "graph", label: "图遍历", description: "BFS 队列与 DFS 递归访问顺序" },
];

const linkedListOperations: Array<{ key: LinkedListOperation; label: string }> = [
  { key: "find", label: "查找" },
  { key: "insert", label: "插入" },
  { key: "delete", label: "删除" },
];

const treeOperations: Array<{ key: BinaryTreeOperation; label: string }> = [
  { key: "insert", label: "插入" },
  { key: "find", label: "查找" },
  { key: "delete", label: "删除" },
  { key: "preorder", label: "前序遍历" },
  { key: "inorder", label: "中序遍历" },
  { key: "postorder", label: "后序遍历" },
];

const graphOperations: Array<{ key: GraphOperation; label: string }> = [
  { key: "bfs", label: "BFS" },
  { key: "dfs", label: "DFS" },
];

function parseInput(raw: string) {
  const values = raw
    .split(/[，,\s]+/)
    .map((item) => Number(item.trim()))
    .filter((value) => Number.isFinite(value) && value > 0)
    .slice(0, 10);
  return values.length > 0 ? values : [45, 25, 65, 18, 33, 58, 72];
}

function randomInput() {
  return Array.from({ length: 8 }, () => Math.floor(Math.random() * 80) + 10).join(", ");
}

export function AnimationDemoPage() {
  const [activeTab, setActiveTab] = useState<DemoTab>("sorting");
  const [inputText, setInputText] = useState(DEFAULT_INPUT);
  const [speed, setSpeed] = useState(1);
  const [sortName, setSortName] = useState(SORT_ALGORITHMS[0].name);
  const [linkedListOperation, setLinkedListOperation] = useState<LinkedListOperation>("find");
  const [treeOperation, setTreeOperation] = useState<BinaryTreeOperation>("inorder");
  const [graphOperation, setGraphOperation] = useState<GraphOperation>("bfs");

  const inputValues = useMemo(() => parseInput(inputText), [inputText]);
  const selectedSort = SORT_ALGORITHMS.find((item) => item.name === sortName) ?? SORT_ALGORITHMS[0];

  const sortingSteps = useMemo(() => selectedSort.generateSteps(inputValues), [inputValues, selectedSort]);
  const linkedListSteps = useMemo(
    () => generateLinkedListSteps(inputValues, linkedListOperation),
    [inputValues, linkedListOperation]
  );
  const treeSteps = useMemo(() => generateBinaryTreeSteps(inputValues, treeOperation), [inputValues, treeOperation]);
  const graphSteps = useMemo(() => generateGraphSteps(graphOperation), [graphOperation]);

  const controls = (
    <div className="panel shrink-0 border-emerald-100 bg-white/95 !py-4">
      <h2 className="text-lg font-semibold text-slate-900">数据集与操作选择（自定义输入）</h2>
      <p className="mt-2 text-sm text-slate-500">输入正整数数组，逗号、空格或中文逗号均可分隔，最多取前 10 个元素。</p>
      <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center">
        <input
          className="min-h-10 flex-1 rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-700 outline-none transition focus:border-emerald-300 focus:ring-4 focus:ring-emerald-100"
          onChange={(event) => setInputText(event.target.value)}
          placeholder="例如：45, 25, 65, 18"
          value={inputText}
        />
        <div className="flex shrink-0 gap-2">
          <button
            className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-100"
            onClick={() => setInputText(randomInput())}
            type="button"
          >
            随机生成
          </button>
          <button
            className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            onClick={() => setInputText(DEFAULT_INPUT)}
            type="button"
          >
            使用预设
          </button>
        </div>
      </div>
    </div>
  );

  const animationPanelClass = "panel flex min-h-0 flex-1 flex-col gap-4";

  return (
    <section className="-my-1 flex min-h-[calc(100vh-6.5rem)] flex-col gap-3">
      <div className="grid shrink-0 gap-3 lg:grid-cols-4">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            className={`rounded-[1.5rem] border p-3.5 text-left transition ${
              activeTab === tab.key
                ? "border-emerald-300 bg-emerald-600 text-white shadow-sm"
                : "border-slate-200 bg-white/90 text-slate-700 hover:border-emerald-200 hover:bg-white"
            }`}
            onClick={() => setActiveTab(tab.key)}
            type="button"
          >
            <span className="text-base font-semibold">{tab.label}</span>
            <span className={`mt-1 block text-sm leading-snug ${activeTab === tab.key ? "text-emerald-50" : "text-slate-500"}`}>{tab.description}</span>
          </button>
        ))}
      </div>

      {controls}

      {activeTab === "sorting" ? (
        <div className={animationPanelClass}>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold text-slate-900">5 种排序算法</h2>
            <div className="flex flex-wrap gap-2">
              {SORT_ALGORITHMS.map((algorithm) => (
                <button
                  key={algorithm.name}
                  className={`rounded-full px-3 py-1.5 text-sm transition ${
                    sortName === algorithm.name ? "bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                  onClick={() => setSortName(algorithm.name)}
                  type="button"
                >
                  {algorithm.nameZh}
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            <AnimationContainer codeLines={selectedSort.code} fill onSpeedChange={setSpeed} speed={speed} steps={sortingSteps}>
              {(step) => <SortingVisualizer step={step} />}
            </AnimationContainer>
          </div>
        </div>
      ) : null}

      {activeTab === "linkedlist" ? (
        <div className={animationPanelClass}>
          <OperationHeader
            options={linkedListOperations}
            title="单链表操作动画"
            value={linkedListOperation}
            onChange={setLinkedListOperation}
          />
          <div className="flex min-h-0 flex-1 flex-col">
            <AnimationContainer codeLines={getLinkedListCode(linkedListOperation)} fill onSpeedChange={setSpeed} speed={speed} steps={linkedListSteps}>
              {(step) => <LinkedListVisualizer step={step} />}
            </AnimationContainer>
          </div>
        </div>
      ) : null}

      {activeTab === "tree" ? (
        <div className={animationPanelClass}>
          <OperationHeader
            options={treeOperations}
            title="二叉搜索树操作与遍历"
            value={treeOperation}
            onChange={setTreeOperation}
          />
          <div className="flex min-h-0 flex-1 flex-col">
            <AnimationContainer codeLines={getBinaryTreeCode(treeOperation)} fill onSpeedChange={setSpeed} speed={speed} steps={treeSteps}>
              {(step) => <BinaryTreeVisualizer step={step} />}
            </AnimationContainer>
          </div>
        </div>
      ) : null}

      {activeTab === "graph" ? (
        <div className={animationPanelClass}>
          <OperationHeader
            options={graphOperations}
            title="图 BFS / DFS 遍历"
            value={graphOperation}
            onChange={setGraphOperation}
          />
          <div className="flex min-h-0 flex-1 flex-col">
            <AnimationContainer codeLines={getGraphCode(graphOperation)} fill onSpeedChange={setSpeed} speed={speed} steps={graphSteps}>
              {(step) => <GraphVisualizer step={step} />}
            </AnimationContainer>
          </div>
        </div>
      ) : null}
    </section>
  );
}

type OperationHeaderProps<T extends string> = {
  title: string;
  value: T;
  options: Array<{ key: T; label: string }>;
  onChange: (value: T) => void;
};

function OperationHeader<T extends string>({ title, value, options, onChange }: OperationHeaderProps<T>) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.key}
            className={`rounded-full px-3 py-1.5 text-sm transition ${
              value === option.key ? "bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
            onClick={() => onChange(option.key)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
