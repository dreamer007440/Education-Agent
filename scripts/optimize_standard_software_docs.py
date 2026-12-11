from __future__ import annotations

from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION_START
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_ROW_HEIGHT_RULE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


DOC_DIR = Path("docs/标准软件工程文档")
TMP_DIR = Path("release/tmp-standard-docs")
DOC_FILES = [
    "01-需求规格说明书.docx",
    "02-概要设计说明书.docx",
    "03-详细设计说明书.docx",
    "04-测试报告.docx",
    "05-项目总结报告.docx",
]

BODY_FONT = "宋体"
HEADING_FONT = "黑体"
BODY_SIZE = Pt(10.5)
H1_SIZE = Pt(22)
H2_SIZE = Pt(15)
H3_SIZE = Pt(14)
ACCENT = RGBColor(30, 64, 175)
HEADER_FILL = "DBEAFE"


def set_east_asia_font(run, font_name: str, size: Pt | None = None, bold: bool | None = None):
    run.font.name = font_name
    if run._element.rPr is None:
        run._element.get_or_add_rPr()
    run._element.rPr.rFonts.set(qn("w:eastAsia"), font_name)
    if size is not None:
        run.font.size = size
    if bold is not None:
        run.bold = bold


def set_cell_shading(cell, fill: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=120, start=120, bottom=120, end=120):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.find(qn("w:tcMar"))
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for margin_type, value in {
        "top": top,
        "start": start,
        "bottom": bottom,
        "end": end,
    }.items():
        node = tc_mar.find(qn(f"w:{margin_type}"))
        if node is None:
            node = OxmlElement(f"w:{margin_type}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_width(table, width_dxa: int = 9180):
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(width_dxa))
    tbl_w.set(qn("w:type"), "dxa")
    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), "0")
    tbl_ind.set(qn("w:type"), "dxa")
    table.autofit = True


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.text = ""
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = "PAGE"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(begin)
    run._r.append(instr)
    run._r.append(end)
    set_east_asia_font(run, BODY_FONT, Pt(9))


def normalize_styles(doc: Document):
    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = BODY_FONT
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), BODY_FONT)
    normal.font.size = BODY_SIZE
    normal.paragraph_format.line_spacing = 1.5
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(6)

    for name, size, before, after in [
        ("Heading 1", H1_SIZE, 18, 10),
        ("Heading 2", H2_SIZE, 12, 6),
        ("Heading 3", H3_SIZE, 8, 4),
    ]:
        style = styles[name]
        style.font.name = HEADING_FONT
        style._element.rPr.rFonts.set(qn("w:eastAsia"), HEADING_FONT)
        style.font.size = size
        style.font.bold = True
        style.font.color.rgb = RGBColor(0, 0, 0)
        style.paragraph_format.line_spacing = 1.5
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True

    for list_style in ["List Bullet", "List Number"]:
        if list_style in styles:
            style = styles[list_style]
            style.font.name = BODY_FONT
            style._element.rPr.rFonts.set(qn("w:eastAsia"), BODY_FONT)
            style.font.size = BODY_SIZE
            style.paragraph_format.line_spacing = 1.5
            style.paragraph_format.space_after = Pt(3)


def normalize_sections(doc: Document):
    for i, section in enumerate(doc.sections):
        section.page_width = Cm(21)
        section.page_height = Cm(29.7)
        section.top_margin = Cm(2.5)
        section.bottom_margin = Cm(2.5)
        section.left_margin = Cm(2)
        section.right_margin = Cm(2)
        section.header_distance = Cm(1.5)
        section.footer_distance = Cm(1.5)
        section.start_type = WD_SECTION_START.NEW_PAGE
        if i >= 1:
            section.footer.is_linked_to_previous = False
            add_page_number(section.footer.paragraphs[0])


def normalize_paragraphs(doc: Document):
    for p in doc.paragraphs:
        text = p.text.strip()
        p.paragraph_format.line_spacing = 1.5
        if p.style and p.style.name.startswith("Heading"):
            p.paragraph_format.keep_with_next = True
        if text.startswith("表 ") or text.startswith("图 "):
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_before = Pt(3)
            p.paragraph_format.space_after = Pt(8)
            for run in p.runs:
                set_east_asia_font(run, BODY_FONT, BODY_SIZE, True)
        elif text.startswith("提示："):
            p.paragraph_format.left_indent = Cm(0.4)
            p.paragraph_format.right_indent = Cm(0.4)
            for run in p.runs:
                set_east_asia_font(run, BODY_FONT, Pt(10), False)
                run.font.color.rgb = RGBColor(71, 85, 105)
        else:
            for run in p.runs:
                if run.text:
                    set_east_asia_font(run, BODY_FONT, BODY_SIZE)


def normalize_tables(doc: Document):
    for table in doc.tables:
        set_table_width(table)
        for row_idx, row in enumerate(table.rows):
            row.height_rule = WD_ROW_HEIGHT_RULE.AT_LEAST
            row.height = Cm(0.82)
            for cell in row.cells:
                cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
                set_cell_margins(cell)
                if row_idx == 0:
                    set_cell_shading(cell, HEADER_FILL)
                for p in cell.paragraphs:
                    p.paragraph_format.line_spacing = 1.25
                    p.paragraph_format.space_before = Pt(0)
                    p.paragraph_format.space_after = Pt(2)
                    if row_idx == 0:
                        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    for run in p.runs:
                        set_east_asia_font(run, BODY_FONT, BODY_SIZE, row_idx == 0)
                        if row_idx == 0:
                            run.font.color.rgb = ACCENT


def normalize_properties(doc: Document):
    props = doc.core_properties
    props.author = "项目团队"
    props.last_modified_by = "项目团队"
    props.keywords = "中国软件杯; 软件工程文档; 智学多体; UTF-8"
    props.subject = "标准软件工程文档"


def optimize(path: Path):
    doc = Document(path)
    normalize_styles(doc)
    normalize_sections(doc)
    normalize_paragraphs(doc)
    normalize_tables(doc)
    normalize_properties(doc)
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    tmp_path = TMP_DIR / f"{path.stem}.optimized.tmp.docx"
    doc.save(tmp_path)
    tmp_path.replace(path)
    print(f"optimized: {path}")


def main():
    for filename in DOC_FILES:
        optimize(DOC_DIR / filename)


if __name__ == "__main__":
    main()
