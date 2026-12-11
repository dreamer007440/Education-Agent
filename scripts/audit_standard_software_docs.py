from __future__ import annotations

from pathlib import Path

from docx import Document


DOC_DIR = Path("docs/标准软件工程文档")


def pt(value):
    return None if value is None else round(value.pt, 1)


def cm(value):
    return None if value is None else round(value.cm, 1)


def audit(path: Path):
    doc = Document(path)
    normal = doc.styles["Normal"]
    h1 = doc.styles["Heading 1"]
    h2 = doc.styles["Heading 2"]
    first = doc.sections[0]
    footer_has_page = any("PAGE" in p._p.xml for s in doc.sections[1:] for p in s.footer.paragraphs)
    captions = [p.text.strip() for p in doc.paragraphs if p.text.strip().startswith(("图 ", "表 "))]
    print(path.name)
    print("  页面:", cm(first.page_width), "x", cm(first.page_height), "cm")
    print("  边距:", cm(first.top_margin), cm(first.bottom_margin), cm(first.left_margin), cm(first.right_margin), "cm")
    print("  正文:", normal.font.name, pt(normal.font.size), "行距", normal.paragraph_format.line_spacing)
    print("  一级标题:", h1.font.name, pt(h1.font.size))
    print("  二级标题:", h2.font.name, pt(h2.font.size))
    print("  表格数:", len(doc.tables), "图表题注数:", len(captions), "目录后页码:", footer_has_page)


def main():
    for path in sorted(DOC_DIR.glob("*.docx")):
        audit(path)


if __name__ == "__main__":
    main()
