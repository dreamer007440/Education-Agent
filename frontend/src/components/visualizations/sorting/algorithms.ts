import type { AnimationStep, SortAlgorithm } from "../types";

function step(
  data: number[],
  description: string,
  codeLine: number,
  extras: Partial<AnimationStep> = {}
): AnimationStep {
  return {
    data: [...data],
    highlights: extras.highlights ?? [],
    codeLine,
    description,
    ...extras,
  };
}

function allSorted(input: number[]) {
  return input.map((_, index) => index);
}

function bubbleSortSteps(input: number[]): AnimationStep[] {
  const arr = [...input];
  const steps: AnimationStep[] = [step(arr, "从左到右比较相邻元素，较大的元素会逐步冒泡到末尾。", 1)];

  for (let i = 0; i < arr.length - 1; i += 1) {
    for (let j = 0; j < arr.length - i - 1; j += 1) {
      steps.push(
        step(arr, `比较 data[${j}] 与 data[${j + 1}]。`, 3, {
          highlights: [j, j + 1],
          compared: [j, j + 1],
          sorted: Array.from({ length: i }, (_, index) => arr.length - 1 - index),
          variables: { i: String(i), j: String(j) },
        })
      );
      if (arr[j] > arr[j + 1]) {
        [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
        steps.push(
          step(arr, `交换 ${arr[j + 1]} 与 ${arr[j]}，较大值向右移动。`, 5, {
            highlights: [j, j + 1],
            swapped: [j, j + 1],
            sorted: Array.from({ length: i }, (_, index) => arr.length - 1 - index),
            variables: { i: String(i), j: String(j) },
          })
        );
      }
    }
    steps.push(
      step(arr, `第 ${i + 1} 轮结束，末尾第 ${i + 1} 个元素已归位。`, 2, {
        sorted: Array.from({ length: i + 1 }, (_, index) => arr.length - 1 - index),
        variables: { i: String(i) },
      })
    );
  }

  steps.push(step(arr, "排序完成。", 6, { sorted: allSorted(arr) }));
  return steps;
}

function selectionSortSteps(input: number[]): AnimationStep[] {
  const arr = [...input];
  const steps: AnimationStep[] = [step(arr, "每轮从未排序区间中选择最小元素，放到当前位置。", 1)];

  for (let i = 0; i < arr.length - 1; i += 1) {
    let minIndex = i;
    steps.push(
      step(arr, `从位置 ${i} 开始寻找最小值。`, 2, {
        highlights: [i],
        sorted: Array.from({ length: i }, (_, index) => index),
        variables: { i: String(i), minIndex: String(minIndex) },
      })
    );

    for (let j = i + 1; j < arr.length; j += 1) {
      steps.push(
        step(arr, `比较当前最小值 data[${minIndex}] 与 data[${j}]。`, 4, {
          highlights: [minIndex, j],
          compared: [minIndex, j],
          sorted: Array.from({ length: i }, (_, index) => index),
          variables: { i: String(i), j: String(j), minIndex: String(minIndex) },
        })
      );
      if (arr[j] < arr[minIndex]) {
        minIndex = j;
        steps.push(
          step(arr, `更新最小值位置为 ${minIndex}。`, 5, {
            highlights: [minIndex],
            sorted: Array.from({ length: i }, (_, index) => index),
            variables: { i: String(i), minIndex: String(minIndex) },
          })
        );
      }
    }

    if (minIndex !== i) {
      [arr[i], arr[minIndex]] = [arr[minIndex], arr[i]];
      steps.push(
        step(arr, `交换位置 ${i} 与最小值位置 ${minIndex}。`, 7, {
          highlights: [i, minIndex],
          swapped: [i, minIndex],
          sorted: Array.from({ length: i + 1 }, (_, index) => index),
          variables: { i: String(i), minIndex: String(minIndex) },
        })
      );
    } else {
      steps.push(
        step(arr, `位置 ${i} 已经是未排序区间的最小值。`, 7, {
          highlights: [i],
          sorted: Array.from({ length: i + 1 }, (_, index) => index),
          variables: { i: String(i), minIndex: String(minIndex) },
        })
      );
    }
  }

  steps.push(step(arr, "排序完成。", 8, { sorted: allSorted(arr) }));
  return steps;
}

function insertionSortSteps(input: number[]): AnimationStep[] {
  const arr = [...input];
  const steps: AnimationStep[] = [step(arr, "维护左侧有序区间，将新元素插入到正确位置。", 1, { sorted: [0] })];

  for (let i = 1; i < arr.length; i += 1) {
    const key = arr[i];
    let j = i - 1;
    steps.push(
      step(arr, `取出 data[${i}] = ${key}，准备插入左侧有序区间。`, 2, {
        highlights: [i],
        sorted: Array.from({ length: i }, (_, index) => index),
        variables: { i: String(i), key: String(key), j: String(j) },
      })
    );

    while (j >= 0 && arr[j] > key) {
      steps.push(
        step(arr, `${arr[j]} 大于 ${key}，向右移动一格。`, 4, {
          highlights: [j, j + 1],
          compared: [j, j + 1],
          sorted: Array.from({ length: i }, (_, index) => index).filter((index) => index !== j + 1),
          variables: { i: String(i), key: String(key), j: String(j) },
        })
      );
      arr[j + 1] = arr[j];
      j -= 1;
      steps.push(
        step(arr, "空位继续向左移动。", 5, {
          highlights: [j + 1],
          variables: { i: String(i), key: String(key), j: String(j) },
        })
      );
    }
    arr[j + 1] = key;
    steps.push(
      step(arr, `将 ${key} 插入到位置 ${j + 1}。`, 6, {
        highlights: [j + 1],
        sorted: Array.from({ length: i + 1 }, (_, index) => index),
        variables: { i: String(i), key: String(key), insertAt: String(j + 1) },
      })
    );
  }

  steps.push(step(arr, "排序完成。", 7, { sorted: allSorted(arr) }));
  return steps;
}

function mergeSortSteps(input: number[]): AnimationStep[] {
  const arr = [...input];
  const steps: AnimationStep[] = [step(arr, "递归拆分数组，再将有序子数组合并。", 1)];

  function merge(left: number, mid: number, right: number) {
    const leftPart = arr.slice(left, mid + 1);
    const rightPart = arr.slice(mid + 1, right + 1);
    let i = 0;
    let j = 0;
    let k = left;

    steps.push(
      step(arr, `合并区间 [${left}, ${mid}] 与 [${mid + 1}, ${right}]。`, 5, {
        highlights: Array.from({ length: right - left + 1 }, (_, index) => left + index),
        variables: { left: String(left), mid: String(mid), right: String(right) },
      })
    );

    while (i < leftPart.length && j < rightPart.length) {
      steps.push(
        step(arr, `比较左侧 ${leftPart[i]} 与右侧 ${rightPart[j]}。`, 6, {
          highlights: [left + i, mid + 1 + j],
          compared: [left + i, mid + 1 + j],
          variables: { i: String(i), j: String(j), k: String(k) },
        })
      );
      if (leftPart[i] <= rightPart[j]) {
        arr[k] = leftPart[i];
        i += 1;
      } else {
        arr[k] = rightPart[j];
        j += 1;
      }
      steps.push(
        step(arr, `写入位置 ${k}，合并区间继续推进。`, 7, {
          highlights: [k],
          variables: { i: String(i), j: String(j), k: String(k) },
        })
      );
      k += 1;
    }

    while (i < leftPart.length) {
      arr[k] = leftPart[i];
      steps.push(step(arr, `复制左侧剩余元素 ${leftPart[i]} 到位置 ${k}。`, 9, { highlights: [k] }));
      i += 1;
      k += 1;
    }
    while (j < rightPart.length) {
      arr[k] = rightPart[j];
      steps.push(step(arr, `复制右侧剩余元素 ${rightPart[j]} 到位置 ${k}。`, 10, { highlights: [k] }));
      j += 1;
      k += 1;
    }

    steps.push(
      step(arr, `区间 [${left}, ${right}] 合并完成。`, 11, {
        sorted: Array.from({ length: right - left + 1 }, (_, index) => left + index),
      })
    );
  }

  function sort(left: number, right: number) {
    if (left >= right) {
      return;
    }
    const mid = Math.floor((left + right) / 2);
    steps.push(step(arr, `拆分区间 [${left}, ${right}]，中点为 ${mid}。`, 3, { highlights: [left, right] }));
    sort(left, mid);
    sort(mid + 1, right);
    merge(left, mid, right);
  }

  sort(0, arr.length - 1);
  steps.push(step(arr, "排序完成。", 12, { sorted: allSorted(arr) }));
  return steps;
}

function quickSortSteps(input: number[]): AnimationStep[] {
  const arr = [...input];
  const steps: AnimationStep[] = [step(arr, "选择基准值，将小于基准的元素移动到左侧。", 1)];

  function partition(low: number, high: number) {
    const pivot = arr[high];
    let i = low - 1;
    steps.push(
      step(arr, `选择 data[${high}] = ${pivot} 作为基准值。`, 3, {
        highlights: [high],
        variables: { low: String(low), high: String(high), pivot: String(pivot) },
      })
    );

    for (let j = low; j < high; j += 1) {
      steps.push(
        step(arr, `比较 data[${j}] 与基准值 ${pivot}。`, 5, {
          highlights: [j, high],
          compared: [j, high],
          variables: { i: String(i), j: String(j), pivot: String(pivot) },
        })
      );
      if (arr[j] < pivot) {
        i += 1;
        [arr[i], arr[j]] = [arr[j], arr[i]];
        steps.push(
          step(arr, `将 ${arr[i]} 放入小于基准的左侧区域。`, 7, {
            highlights: [i, j],
            swapped: [i, j],
            variables: { i: String(i), j: String(j), pivot: String(pivot) },
          })
        );
      }
    }

    [arr[i + 1], arr[high]] = [arr[high], arr[i + 1]];
    steps.push(
      step(arr, `基准值 ${pivot} 归位到位置 ${i + 1}。`, 9, {
        highlights: [i + 1],
        swapped: [i + 1, high],
        sorted: [i + 1],
        variables: { pivotIndex: String(i + 1) },
      })
    );
    return i + 1;
  }

  function sort(low: number, high: number) {
    if (low < high) {
      steps.push(step(arr, `处理区间 [${low}, ${high}]。`, 2, { highlights: [low, high] }));
      const pivotIndex = partition(low, high);
      sort(low, pivotIndex - 1);
      sort(pivotIndex + 1, high);
    }
  }

  sort(0, arr.length - 1);
  steps.push(step(arr, "排序完成。", 10, { sorted: allSorted(arr) }));
  return steps;
}

export const SORT_ALGORITHMS: SortAlgorithm[] = [
  {
    name: "bubble",
    nameZh: "冒泡排序",
    code: [
      "for i = 0 to n - 2",
      "  for j = 0 to n - i - 2",
      "    compare data[j], data[j + 1]",
      "    if data[j] > data[j + 1]",
      "      swap(data[j], data[j + 1])",
      "return data",
    ],
    generateSteps: bubbleSortSteps,
  },
  {
    name: "selection",
    nameZh: "选择排序",
    code: [
      "for i = 0 to n - 2",
      "  minIndex = i",
      "  for j = i + 1 to n - 1",
      "    compare data[minIndex], data[j]",
      "    if data[j] < data[minIndex] then minIndex = j",
      "  if minIndex != i",
      "    swap(data[i], data[minIndex])",
      "return data",
    ],
    generateSteps: selectionSortSteps,
  },
  {
    name: "insertion",
    nameZh: "插入排序",
    code: [
      "for i = 1 to n - 1",
      "  key = data[i]",
      "  j = i - 1",
      "  while j >= 0 and data[j] > key",
      "    data[j + 1] = data[j]",
      "  data[j + 1] = key",
      "return data",
    ],
    generateSteps: insertionSortSteps,
  },
  {
    name: "merge",
    nameZh: "归并排序",
    code: [
      "mergeSort(left, right)",
      "  if left >= right return",
      "  mid = (left + right) / 2",
      "  mergeSort(left, mid); mergeSort(mid + 1, right)",
      "  merge two sorted ranges",
      "    compare leftValue and rightValue",
      "    write smaller value back",
      "  copy remaining left values",
      "  copy remaining right values",
      "  finish this range",
      "return data",
      "done",
    ],
    generateSteps: mergeSortSteps,
  },
  {
    name: "quick",
    nameZh: "快速排序",
    code: [
      "quickSort(low, high)",
      "  if low < high",
      "    pivot = data[high]",
      "    i = low - 1",
      "    for j = low to high - 1 compare data[j], pivot",
      "      if data[j] < pivot",
      "        i++; swap(data[i], data[j])",
      "    swap(data[i + 1], data[high])",
      "    quickSort(left); quickSort(right)",
      "return data",
    ],
    generateSteps: quickSortSteps,
  },
];

