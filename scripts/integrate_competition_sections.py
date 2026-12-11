from __future__ import annotations

from copy import deepcopy
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn


DOC_DIR = Path("docs/标准软件工程文档")
TMP_DIR = Path("release/tmp-standard-docs")
MARKER = "文档专项优化：比赛要求对齐"


PLANS = {
    "01-需求规格说明书.docx": [
        {
            "old": "1 新时代大学生学习需求与应用场景分析",
            "new": "2.4 新时代大学生学习需求与应用场景分析",
            "before": "3 功能需求",
        },
        {
            "old": "2 前沿 AI 技术与需求结合点",
            "new": "3.7 前沿 AI 技术与功能需求结合点",
            "before": "4 非功能需求",
        },
        {
            "old": "3 需求数据与案例支撑",
            "new": "7.2 需求数据与案例支撑",
            "before": "8 参考资料",
        },
    ],
    "02-概要设计说明书.docx": [
        {
            "old": "1 智能体总体架构设计",
            "new": "2.4 智能体总体架构设计",
            "before": "3 三端设计",
        },
        {
            "old": "2 用户界面与三端协同设计",
            "new": "3.4 用户界面与三端协同设计",
            "before": "4 核心业务流程设计",
        },
        {
            "old": "3 系统集成与部署设计",
            "new": "7.1 系统集成与部署设计",
            "before": "8 安全与可靠性设计",
        },
    ],
    "03-详细设计说明书.docx": [
        {
            "old": "3 优化策略与用户体验提升",
            "new": "2.4 优化策略与用户体验提升",
            "before": "3 后端详细设计",
        },
        {
            "old": "1 智能体详细实现方法",
            "new": "3.6 智能体详细实现方法",
            "before": "4 数据结构设计",
        },
        {
            "old": "2 前沿 AI 融合实现细节",
            "new": "3.7 前沿 AI 融合实现细节",
            "before": "4 数据结构设计",
        },
    ],
    "04-测试报告.docx": [
        {
            "old": "1 技术开发全流程测试覆盖",
            "new": "4.1 技术开发全流程测试覆盖",
            "before": "5 测试用例与结果",
        },
        {
            "old": "2 前沿 AI 功能专项测试",
            "new": "5.1 前沿 AI 功能专项测试",
            "before": "6 测试统计",
        },
        {
            "old": "3 UI 与可读性测试",
            "new": "5.2 UI 与可读性测试",
            "before": "6 测试统计",
        },
    ],
    "05-项目总结报告.docx": [
        {
            "old": "1 创新实践总结",
            "new": "3.1 创新实践总结",
            "before": "4 项目实施过程",
        },
        {
            "old": "2 用户体验提升策略",
            "new": "6.2 用户体验提升策略",
            "before": "7 交付物清单",
        },
        {
            "old": "3 深度与广度体现",
            "new": "9.1 深度与广度体现",
            "before": None,
        },
    ],
}


STALE_TOC_TEXTS = [
    MARKER,
    "1 新时代大学生学习需求与应用场景分析",
    "2 前沿 AI 技术与需求结合点",
    "3 需求数据与案例支撑",
    "1 智能体总体架构设计",
    "2 用户界面与三端协同设计",
    "3 系统集成与部署设计",
    "1 智能体详细实现方法",
    "2 前沿 AI 融合实现细节",
    "3 优化策略与用户体验提升",
    "1 技术开发全流程测试覆盖",
    "2 前沿 AI 功能专项测试",
    "3 UI 与可读性测试",
    "1 创新实践总结",
    "2 用户体验提升策略",
    "3 深度与广度体现",
]


def iter_body_children(doc: Document):
    return [child for child in doc.element.body if child.tag != qn("w:sectPr")]


def element_text(element) -> str:
    if element.tag != qn("w:p"):
        return ""
    texts = [node.text for node in element.iter(qn("w:t")) if node.text]
    return "".join(texts).strip()


def paragraph_style(element) -> str:
    if element.tag != qn("w:p"):
        return ""
    p_pr = element.find(qn("w:pPr"))
    if p_pr is None:
        return ""
    p_style = p_pr.find(qn("w:pStyle"))
    if p_style is None:
        return ""
    return p_style.get(qn("w:val"), "")


def set_paragraph_text(element, text: str) -> None:
    for child in list(element):
        if child.tag == qn("w:r"):
            element.remove(child)
    run = OxmlElement("w:r")
    t = OxmlElement("w:t")
    t.text = text
    run.append(t)
    element.append(run)


def find_child_index(children, text: str) -> int | None:
    for i, child in enumerate(children):
        if element_text(child) == text:
            return i
    return None


def next_plan_start(children, current_index: int, plan_old_texts: set[str]) -> int:
    for i in range(current_index + 1, len(children)):
        if element_text(children[i]) in plan_old_texts:
            return i
    return len(children)


def remove_stale_toc_entries(doc: Document) -> None:
    body = doc.element.body
    for child in list(body):
        text = element_text(child)
        style = paragraph_style(child)
        if MARKER in text:
            body.remove(child)
            continue
        if style.lower().startswith("toc") and any(item in text for item in STALE_TOC_TEXTS):
            body.remove(child)


def remove_marker_intro(doc: Document) -> None:
    body = doc.element.body
    children = iter_body_children(doc)
    marker_index = find_child_index(children, MARKER)
    if marker_index is None:
        return
    marker = children[marker_index]
    body.remove(marker)
    children = iter_body_children(doc)
    if marker_index < len(children):
        next_child = children[marker_index]
        next_text = element_text(next_child)
        if next_child.tag == qn("w:p") and next_text and not paragraph_style(next_child).startswith("Heading"):
            body.remove(next_child)


def extract_blocks(doc: Document, plan: list[dict]) -> dict[str, list]:
    body = doc.element.body
    old_texts = {item["old"] for item in plan}
    blocks: dict[str, list] = {}
    for item in plan:
        children = iter_body_children(doc)
        start = find_child_index(children, item["old"])
        if start is None:
            continue
        end = next_plan_start(children, start, old_texts)
        block = [deepcopy(child) for child in children[start:end]]
        if block:
            set_paragraph_text(block[0], item["new"])
        for child in children[start:end]:
            body.remove(child)
        blocks[item["old"]] = block
    return blocks


def insert_block_before(doc: Document, before_text: str | None, block: list) -> None:
    if not block:
        return
    body = doc.element.body
    if before_text is None:
        sect_pr = body.find(qn("w:sectPr"))
        for element in block:
            body.insert(body.index(sect_pr) if sect_pr is not None else len(body), element)
        return
    children = iter_body_children(doc)
    target_index = find_child_index(children, before_text)
    if target_index is None:
        insert_block_before(doc, None, block)
        return
    target = children[target_index]
    for element in block:
        body.insert(body.index(target), element)


def integrate_document(path: Path) -> None:
    plan = PLANS[path.name]
    doc = Document(path)
    remove_stale_toc_entries(doc)
    remove_marker_intro(doc)
    blocks = extract_blocks(doc, plan)
    for item in plan:
        insert_block_before(doc, item["before"], blocks.get(item["old"], []))
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    tmp = TMP_DIR / f"{path.stem}.integrated.tmp.docx"
    doc.save(tmp)
    tmp.replace(path)
    print(f"integrated: {path.name}")


def main() -> None:
    for filename in PLANS:
        integrate_document(DOC_DIR / filename)


if __name__ == "__main__":
    main()
