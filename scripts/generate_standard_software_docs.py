from __future__ import annotations

from pathlib import Path
from typing import Iterable

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


OUTPUT_DIR = Path("docs/标准软件工程文档")
PROJECT_NAME = "智学多体：面向《数据结构》的个性化学习多智能体平台"
TEAM_NAME = "项目团队"
DOC_DATE = "2026 年 7 月"


def set_run_font(run, font_name: str, size: Pt | None = None, bold: bool | None = None):
    run.font.name = font_name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), font_name)
    if size is not None:
        run.font.size = size
    if bold is not None:
        run.bold = bold


def set_paragraph_format(paragraph, *, first_line: bool = False, align=None):
    paragraph.paragraph_format.line_spacing = 1.5
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(6)
    if first_line:
        paragraph.paragraph_format.first_line_indent = Cm(0.74)
    if align is not None:
        paragraph.alignment = align


def set_cell_text(cell, text: str, *, bold: bool = False, center: bool = False):
    cell.text = ""
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.LEFT
    set_paragraph_format(p)
    r = p.add_run(text)
    set_run_font(r, "宋体", Pt(10.5), bold)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run()
    fld_char1 = OxmlElement("w:fldChar")
    fld_char1.set(qn("w:fldCharType"), "begin")
    instr_text = OxmlElement("w:instrText")
    instr_text.set(qn("xml:space"), "preserve")
    instr_text.text = "PAGE"
    fld_char2 = OxmlElement("w:fldChar")
    fld_char2.set(qn("w:fldCharType"), "end")
    run._r.append(fld_char1)
    run._r.append(instr_text)
    run._r.append(fld_char2)


def setup_document(doc: Document):
    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)
    section.left_margin = Cm(2)
    section.right_margin = Cm(2)
    section.header_distance = Cm(1.5)
    section.footer_distance = Cm(1.5)

    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "宋体"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "宋体")
    normal.font.size = Pt(10.5)
    normal.paragraph_format.line_spacing = 1.5
    normal.paragraph_format.space_after = Pt(6)

    for style_name, font_name, size, bold in [
        ("Heading 1", "黑体", 22, True),
        ("Heading 2", "黑体", 15, True),
        ("Heading 3", "黑体", 14, True),
    ]:
        style = styles[style_name]
        style.font.name = font_name
        style._element.rPr.rFonts.set(qn("w:eastAsia"), font_name)
        style.font.size = Pt(size)
        style.font.bold = bold
        style.font.color.rgb = RGBColor(0, 0, 0)
        style.paragraph_format.line_spacing = 1.5
        style.paragraph_format.space_before = Pt(12)
        style.paragraph_format.space_after = Pt(6)


def add_cover(doc: Document, title: str, doc_type: str):
    for _ in range(4):
        doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(PROJECT_NAME)
    set_run_font(r, "黑体", Pt(22), True)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(doc_type)
    set_run_font(r, "黑体", Pt(28), True)

    for _ in range(5):
        doc.add_paragraph()

    meta_rows = [
        ("项目名称", PROJECT_NAME),
        ("文档名称", doc_type),
        ("版本号", "V1.0"),
        ("编制单位", TEAM_NAME),
        ("编制日期", DOC_DATE),
    ]
    table = doc.add_table(rows=len(meta_rows), cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"
    for i, (k, v) in enumerate(meta_rows):
        set_cell_text(table.cell(i, 0), k, bold=True, center=True)
        set_cell_text(table.cell(i, 1), v, center=True)
    doc.add_page_break()


def add_revision_record(doc: Document, doc_type: str):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("文档修订记录")
    set_run_font(r, "黑体", Pt(15), True)
    set_paragraph_format(p)
    table = doc.add_table(rows=1, cols=5)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"
    headers = ["版本", "日期", "修订内容", "编写人", "审核人"]
    for i, header in enumerate(headers):
        set_cell_text(table.cell(0, i), header, bold=True, center=True)
    row = table.add_row().cells
    values = ["V1.0", DOC_DATE, f"形成{doc_type}正式版，补齐比赛答辩与工程交付内容。", TEAM_NAME, TEAM_NAME]
    for i, value in enumerate(values):
        set_cell_text(row[i], value, center=i in {0, 1})
    doc.add_paragraph()


def add_approval_info(doc: Document):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("文档审批信息")
    set_run_font(r, "黑体", Pt(15), True)
    set_paragraph_format(p)
    table = doc.add_table(rows=1, cols=4)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"
    for i, header in enumerate(["角色", "姓名", "职责", "日期"]):
        set_cell_text(table.cell(0, i), header, bold=True, center=True)
    for values in [
        ["编写", TEAM_NAME, "编制文档内容与格式", DOC_DATE],
        ["审核", TEAM_NAME, "核对项目事实与交付口径", DOC_DATE],
        ["批准", TEAM_NAME, "确认用于比赛提交与答辩", DOC_DATE],
    ]:
        row = table.add_row().cells
        for i, value in enumerate(values):
            set_cell_text(row[i], value, center=i in {0, 3})
    doc.add_page_break()


def add_toc_page(doc: Document):
    section = doc.add_section(WD_SECTION.NEW_PAGE)
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)
    section.left_margin = Cm(2)
    section.right_margin = Cm(2)
    section.footer_distance = Cm(1.5)
    section.start_type = WD_SECTION.NEW_PAGE
    section.different_first_page_header_footer = False
    sect_pr = section._sectPr
    pg_num_type = sect_pr.find(qn("w:pgNumType"))
    if pg_num_type is None:
        pg_num_type = OxmlElement("w:pgNumType")
        sect_pr.append(pg_num_type)
    pg_num_type.set(qn("w:start"), "1")
    add_page_number(section.footer.paragraphs[0])

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("目录")
    set_run_font(r, "黑体", Pt(22), True)
    set_paragraph_format(p)

    p = doc.add_paragraph()
    set_paragraph_format(p)
    run = p.add_run()
    fld_char1 = OxmlElement("w:fldChar")
    fld_char1.set(qn("w:fldCharType"), "begin")
    instr_text = OxmlElement("w:instrText")
    instr_text.set(qn("xml:space"), "preserve")
    instr_text.text = 'TOC \\o "1-3" \\h \\z \\u'
    fld_char2 = OxmlElement("w:fldChar")
    fld_char2.set(qn("w:fldCharType"), "separate")
    fld_char3 = OxmlElement("w:fldChar")
    fld_char3.set(qn("w:fldCharType"), "end")
    run._r.append(fld_char1)
    run._r.append(instr_text)
    run._r.append(fld_char2)
    run._r.append(fld_char3)

    p = doc.add_paragraph("提示：在 Word 中打开后可右键目录选择“更新域”，刷新页码。")
    set_paragraph_format(p)
    p.runs[0].font.color.rgb = RGBColor(100, 116, 139)
    doc.add_page_break()


class DocBuilder:
    def __init__(self, title: str, doc_type: str):
        self.doc = Document()
        setup_document(self.doc)
        add_cover(self.doc, title, doc_type)
        add_toc_page(self.doc)
        self.figure_no = 0
        self.table_no = 0

    def h1(self, text: str):
        self.doc.add_heading(text, level=1)

    def h2(self, text: str):
        self.doc.add_heading(text, level=2)

    def h3(self, text: str):
        self.doc.add_heading(text, level=3)

    def p(self, text: str):
        p = self.doc.add_paragraph()
        set_paragraph_format(p, first_line=True)
        r = p.add_run(text)
        set_run_font(r, "宋体", Pt(10.5))

    def bullets(self, items: Iterable[str]):
        for item in items:
            p = self.doc.add_paragraph(style="List Bullet")
            set_paragraph_format(p)
            r = p.add_run(item)
            set_run_font(r, "宋体", Pt(10.5))

    def numbered(self, items: Iterable[str]):
        for item in items:
            p = self.doc.add_paragraph(style="List Number")
            set_paragraph_format(p)
            r = p.add_run(item)
            set_run_font(r, "宋体", Pt(10.5))

    def table(self, headers: list[str], rows: list[list[str]], caption: str):
        table = self.doc.add_table(rows=1, cols=len(headers))
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        table.style = "Table Grid"
        for j, header in enumerate(headers):
            set_cell_text(table.cell(0, j), header, bold=True, center=True)
        for row in rows:
            cells = table.add_row().cells
            for j, value in enumerate(row):
                set_cell_text(cells[j], value, center=(j == 0 or len(value) <= 8))
        self.table_no += 1
        cap = self.doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        set_paragraph_format(cap)
        run = cap.add_run(f"表 {self.table_no} {caption}")
        set_run_font(run, "宋体", Pt(10.5), True)

    def flow(self, steps: list[str], caption: str):
        table = self.doc.add_table(rows=1, cols=len(steps) * 2 - 1)
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        table.style = "Table Grid"
        for idx, step in enumerate(steps):
            cell = table.cell(0, idx * 2)
            set_cell_text(cell, step, bold=True, center=True)
            if idx < len(steps) - 1:
                set_cell_text(table.cell(0, idx * 2 + 1), "→", bold=True, center=True)
        self.figure_no += 1
        cap = self.doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        set_paragraph_format(cap)
        run = cap.add_run(f"图 {self.figure_no} {caption}")
        set_run_font(run, "宋体", Pt(10.5), True)

    def code_block(self, text: str, caption: str | None = None):
        table = self.doc.add_table(rows=1, cols=1)
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        table.style = "Table Grid"
        cell = table.cell(0, 0)
        cell.text = ""
        p = cell.paragraphs[0]
        set_paragraph_format(p)
        run = p.add_run(text)
        set_run_font(run, "Consolas", Pt(9))
        if caption:
            self.figure_no += 1
            cap = self.doc.add_paragraph()
            cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
            set_paragraph_format(cap)
            r = cap.add_run(f"图 {self.figure_no} {caption}")
            set_run_font(r, "宋体", Pt(10.5), True)

    def save(self, filename: str):
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        self.doc.save(OUTPUT_DIR / filename)


def build_srs():
    b = DocBuilder(PROJECT_NAME, "软件需求规格说明书")
    add_revision_record(b.doc, "软件需求规格说明书")
    add_approval_info(b.doc)
    b.h1("1 引言")
    b.h2("1.1 编写目的")
    b.p("本文档用于明确智学多体平台的软件需求边界、功能范围、数据要求、接口要求和非功能要求，为概要设计、详细设计、测试与验收提供依据。文档参考 GB/T 8567-2006《计算机软件文档编制规范》和 GB/T 9385-2008《计算机软件需求规格说明规范》的常见结构编制。")
    b.h2("1.2 项目背景")
    b.p("数据结构课程具有抽象度高、知识点关联强、学习差异明显等特点。传统教学平台通常只能提供统一资源和静态题库，难以根据学生画像、测评表现和学习行为持续调整学习方案。项目旨在构建画像驱动、多智能体协同、测评闭环和三端联动的个性化学习系统。")
    b.h2("1.3 术语定义")
    b.table(["术语", "定义"], [
        ["学生画像", "描述学生学习目标、基础水平、薄弱点、偏好、常见错误等维度的数据对象。"],
        ["学习路径", "系统根据画像与学习证据生成的阶段化学习计划。"],
        ["推荐资源", "系统结合画像、阶段、测评和行为反馈排序后推送给学生的学习材料。"],
        ["干预任务", "教师针对风险学生创建的结构化教学任务，包含触发原因、目标知识点、截止时间和完成回执。"],
        ["BKT-lite", "轻量知识追踪规则，用于估算知识点掌握度，不等同于严格学术 BKT/IRT 模型。"],
    ], "术语定义表")
    b.h2("1.4 参考标准与资料")
    b.table(["资料类别", "资料名称", "用途"], [
        ["国家标准", "GB/T 8567-2006《计算机软件文档编制规范》", "确定软件文档类别、结构和编写口径"],
        ["国家标准", "GB/T 9385-2008《计算机软件需求规格说明规范》", "约束需求规格说明书内容组织"],
        ["项目资料", "README、系统功能说明、三端业务整改验收表", "确定项目当前能力与验收范围"],
        ["比赛资料", "中国软件杯项目申报与答辩要求", "确定材料完整性和答辩展示重点"],
    ], "参考资料清单")
    b.h1("2 任务概述")
    b.h2("2.1 系统目标")
    b.bullets([
        "支持学生通过表单或对话方式构建 6 个以上维度的动态学习画像。",
        "基于画像、阶段目标、测评结果和学习行为生成个性化学习路径。",
        "生成并推荐讲义、练习、思维导图、阅读、代码案例、测评等多类型学习资源。",
        "提供完整测评中心和错题本，支持未答题提醒、交卷反馈和错题自动归档。",
        "打通学生端、教师端和管理端，使教师干预和管理治理基于真实学习证据。",
    ])
    b.h2("2.2 用户角色")
    b.table(["角色", "主要职责", "核心权限"], [
        ["学生", "建档、学习、测评、查看反馈和任务", "访问个人画像、路径、资源、测评、评估和通知"],
        ["教师", "查看学生状态、维护题库、创建干预、查看订正", "访问授权学生和课程范围内的教学数据"],
        ["管理员", "查看业务驾驶舱、配置模型与推荐权重、监控系统", "访问全局统计和管理配置"],
    ], "用户角色与权限需求表")
    b.h2("2.3 总体业务流程")
    b.flow(["画像建档", "路径规划", "资源推荐", "学习测评", "效果评估", "教师干预", "管理治理"], "系统总体业务流程")
    b.h1("3 功能需求")
    sections = [
        ("3.1 学生画像需求", ["支持对话式画像解析。", "展示基础水平、薄弱点、偏好、目标、常见错误等维度。", "支持重新评估画像与 AI 分析建议。"]),
        ("3.2 学习路径需求", ["展示阶段路径、当前阶段、路径调整原因。", "提供路径调整历史记录入口。", "路径应与学习行为、测评结果、推荐资源联动。"]),
        ("3.3 学习资源需求", ["资源按类型分类展示。", "资源详情展示推荐理由、匹配特点和来源引用。", "思维导图资源支持 Spark TTI 与 HiDream 图解生成模型选择。"]),
        ("3.4 测评中心需求", ["提供完整考试页和选择题作答。", "存在未答题时阻止直接交卷并提示。", "提交后展示交卷反馈并自动加入错题本。"]),
        ("3.5 教师端需求", ["学生列表位于教师端学生管理页面上方。", "教师可维护题库并上传题库文档。", "教师可编辑干预任务字段并查看学生订正记录。"]),
        ("3.6 管理端需求", ["业务治理聚焦学生提升、干预效果、测评质量、推荐影响。", "模型配置支持图解模型开放与学生选择。", "日志管理采用点击查看详情方式。"]),
    ]
    for title, items in sections:
        b.h2(title)
        b.bullets(items)
    b.h1("4 非功能需求")
    b.table(["类别", "需求描述"], [
        ["易用性", "页面使用简体中文，操作流程清晰，生成和测评操作有明确反馈。"],
        ["性能", "普通页面接口响应应满足演示场景要求；生成类任务应提供流式进度或状态提示。"],
        ["安全", "学生、教师、管理员接口应按登录身份限制数据范围；生成内容应进行基础安全校验。"],
        ["可靠性", "外部大模型或图像接口不可用时，应提供稳定降级策略。"],
        ["兼容性", "支持主流 Chromium 内核浏览器；后端默认 SQLite 便于演示部署。"],
        ["可维护性", "前后端分层清晰，核心业务逻辑服务化，文档与源码保持 UTF-8。"],
    ], "非功能需求表")
    b.h1("5 数据需求")
    b.p("系统数据主要包括用户、学生画像、学习路径、学习资源、学习行为、测评批次、题库题目、作答记录、错题订正、教师干预、推荐策略和系统日志。数据应支持按学生、课程、知识点、时间维度追溯。")
    b.h2("5.1 数据实体需求")
    b.table(["数据实体", "必备字段", "数据用途"], [
        ["用户与角色", "账号、角色、显示名称、登录状态", "支持学生、教师、管理员分端访问"],
        ["学生画像", "基础水平、薄弱点、偏好、目标、常见错误", "作为路径规划和推荐排序输入"],
        ["学习资源", "资源类型、阶段、内容、推荐元数据、来源引用", "支撑学习资源展示与推荐解释"],
        ["测评题目", "题干、选项、答案、难度、知识点、等价组", "支撑在线考试和题库管理"],
        ["作答记录", "答案、正确性、用时、错因、订正状态", "支撑错题本和学习效果评估"],
        ["干预任务", "原因、目标知识点、截止时间、资源列表、回执", "支撑教师干预闭环"],
    ], "数据实体需求表")
    b.h1("6 外部接口需求")
    b.table(["外部能力", "配置项", "使用场景", "降级策略"], [
        ["大模型问答", "LLM_ENABLED、LLM_API_KEY、LLM_BASE_URL、LLM_MODEL", "画像分析、AI 建议、问答推理", "模板与知识检索兜底"],
        ["Spark TTI", "IMAGE_GENERATION_ENABLED、IMAGE_GENERATION_*", "学生端知识图解生成", "结构化 SVG 或默认稳定模式"],
        ["HiDream", "HIDREAM_IMAGE_ENABLED、HIDREAM_CREATE_URL、HIDREAM_QUERY_URL", "高质量异步图解生成", "不可用时回退 Spark TTI"],
        ["知识库索引", "FAISS 索引文件、课程资料目录", "知识检索、引用来源", "关键词检索兜底"],
    ], "外部接口与降级需求表")
    b.h1("7 验收标准")
    b.table(["编号", "验收项", "通过标准"], [
        ["SRS-01", "画像建档", "可通过对话或表单创建 6+ 维画像。"],
        ["SRS-02", "资源推荐", "资源详情可显示推荐理由和来源引用。"],
        ["SRS-03", "测评闭环", "未答题不可交卷，错题自动进入错题本。"],
        ["SRS-04", "教师干预", "教师创建干预后学生个人中心可收到任务。"],
        ["SRS-05", "管理治理", "管理端展示学习提升、干预效果、测评质量和推荐影响。"],
    ], "需求验收标准表")
    b.h1("8 参考资料")
    b.bullets([
        "GB/T 8567-2006《计算机软件文档编制规范》。",
        "GB/T 9385-2008《计算机软件需求规格说明规范》。",
        "项目 README、系统功能说明、推荐算法与学习评估技术方案、三端业务整改验收表。",
    ])
    b.save("01-需求规格说明书.docx")


def build_hld():
    b = DocBuilder(PROJECT_NAME, "概要设计说明书")
    add_revision_record(b.doc, "概要设计说明书")
    add_approval_info(b.doc)
    b.h1("1 引言")
    b.p("本文档在需求规格说明书基础上描述系统总体架构、模块划分、数据流、接口关系和部署方案，为详细设计与编码实现提供上层设计依据。")
    b.h1("2 总体设计")
    b.h2("2.1 架构风格")
    b.p("系统采用前后端分离架构。前端使用 React、Vite、TypeScript 和 TailwindCSS 构建三端页面；后端使用 FastAPI、SQLAlchemy 和 SQLite 提供 API 服务；知识库采用文档切块、关键词检索与 FAISS 向量召回；可选接入 OpenAI 兼容大模型、Spark TTI 与 HiDream 图像生成能力。")
    b.flow(["学生端/教师端/管理端", "FastAPI 接口层", "业务服务层", "数据库与知识库", "大模型/图像服务"], "系统总体架构")
    b.h2("2.2 模块划分")
    b.table(["模块", "职责", "主要页面/服务"], [
        ["画像模块", "画像创建、对话解析、画像摘要与建议", "ProfilePage、routes_profile_ai"],
        ["路径模块", "阶段路径、调整原因、历史记录", "LearningPathPage、learning_cycle_service"],
        ["资源模块", "资源列表、推荐理由、图解生成、导出", "ResourcesPage、generation_service"],
        ["测评模块", "题库、考试页、作答、错题本、订正", "AssessmentCenterPage、assessment_service"],
        ["教师模块", "学生管理、测评管理、干预任务、热力图", "TeacherDashboardPage"],
        ["管理模块", "业务治理、模型配置、日志与智能体监控", "AdminDashboardPage、AgentsPage"],
    ], "系统模块划分表")
    b.h1("3 三端设计")
    b.h2("3.1 学生端")
    b.p("学生端围绕学习闭环组织导航：学习概览、我的画像、学习路径、学习资源、动画演示、测评中心、学习评估、学习助手、个人中心、答辩演示。学生端重点展示当前任务、资源推荐、测评反馈和教师通知，避免暴露过多管理指标。")
    b.h2("3.2 教师端")
    b.p("教师端面向班级教学决策，重点支持学生列表、风险学生排序、班级知识点矩阵热力图、题库管理、干预任务编辑和订正记录查看。")
    b.h2("3.3 管理端")
    b.p("管理端聚焦答辩主线业务驾驶舱：学生是否提升、教师干预是否有效、测评质量是否可靠、推荐策略如何影响学习资源。复杂授权治理与实验平台暂不作为当前主线展示。")
    b.h1("4 核心业务流程设计")
    b.flow(["学习行为采集", "画像/掌握度更新", "路径调整", "资源重排", "测评验证"], "学习闭环数据流")
    b.flow(["教师发现风险", "创建干预任务", "学生个人中心接收", "执行与复测", "教师查看增益"], "教师干预闭环")
    b.h1("5 数据库概要设计")
    b.table(["数据对象", "关键字段", "说明"], [
        ["StudentProfile", "基础水平、薄弱点、偏好、目标", "学生画像核心表"],
        ["LearningResource", "类型、阶段、内容、来源、元数据", "学习资源表"],
        ["AssessmentBatch", "测评类型、知识点、状态", "测评批次表"],
        ["Question", "题干、选项、答案、难度、知识点", "题库题目表"],
        ["WrongQuestion", "学生、题目、错因、订正状态", "错题本相关数据"],
        ["InterventionTask", "原因、知识点、截止时间、回执", "教师干预任务"],
    ], "主要数据对象表")
    b.h1("6 接口概要设计")
    b.table(["接口类别", "示例路径", "用途"], [
        ["画像接口", "/api/profile-ai/conversation", "对话式画像解析"],
        ["资源接口", "/api/resources/generate-stream", "流式生成资源包"],
        ["图解接口", "/api/resources/{id}/diagram-stream", "生成知识图解"],
        ["测评接口", "/api/assessments/*", "题库、批次、作答、错题"],
        ["评估接口", "/api/evaluation/report", "生成学习效果报告"],
        ["智能体接口", "/api/agents/tasks/*", "任务启动、查询、重试、历史"],
    ], "接口概要表")
    b.h1("7 部署概要设计")
    b.p("系统支持开发模式和演示模式。开发模式下前后端分别启动；演示模式下后端托管前端构建产物，使用单端口访问。默认数据库为 SQLite，便于比赛现场部署和演示。")
    b.h1("8 安全与可靠性设计")
    b.table(["设计点", "概要方案"], [
        ["身份与数据范围", "学生只能访问个人数据，教师访问授权学生和课程数据，管理员访问全局治理数据。"],
        ["内容安全", "对问答和生成内容进行基础安全校验，后续可接入安全拦截 API。"],
        ["失败降级", "LLM、图片生成、向量检索不可用时保留模板、结构化 SVG 或关键词检索兜底。"],
        ["审计追踪", "关键任务、日志、智能体链路和干预操作保留时间与状态记录。"],
    ], "安全与可靠性设计表")
    b.h1("9 设计约束")
    b.bullets([
        "所有用户可见页面使用简体中文。",
        "源码、配置、文档采用 UTF-8 编码。",
        "外部模型能力必须有降级策略，避免现场演示完全依赖网络。",
        "当前版本优先保证可解释、可演示、可验证，不盲目堆叠复杂黑盒模型。",
    ])
    b.save("02-概要设计说明书.docx")


def build_lld():
    b = DocBuilder(PROJECT_NAME, "详细设计说明书")
    add_revision_record(b.doc, "详细设计说明书")
    add_approval_info(b.doc)
    b.h1("1 引言")
    b.p("本文档描述智学多体平台主要模块的内部设计、关键类与函数职责、接口数据结构、算法逻辑和异常处理策略，用于指导编码维护和后续扩展。")
    b.h1("2 前端详细设计")
    b.h2("2.1 学生端页面")
    b.table(["页面", "组件/文件", "详细设计要点"], [
        ["学习资源", "ResourcesPage.tsx", "资源列表与详情分区；图解模型下拉框与生成按钮同一行对齐；根据后端 student_choice_enabled 决定是否允许模型选择。"],
        ["测评中心", "AssessmentCenterPage.tsx", "考试页维护答题状态；提交前检查未答题；交卷后展示反馈并写入错题本。"],
        ["个人中心", "PersonalCenterPage.tsx", "集中展示教师反馈、通知和干预任务；反馈已读后从页面隐藏。"],
        ["学习评估", "EvaluationPage.tsx", "展示三阶段趋势和简洁建议，不堆叠管理端指标。"],
    ], "学生端页面详细设计表")
    b.h2("2.2 教师端页面")
    b.p("TeacherDashboardPage 负责教师端学生管理、测评管理、干预任务和班级热力图展示。学生列表置于页面上方，教师选择学生后查看画像、错题订正、干预任务和风险提示。")
    b.h2("2.3 管理端页面")
    b.p("AdminDashboardPage 聚合业务治理、模型配置、日志管理和监控能力。业务治理仅保留学习提升、干预效果、测评质量、推荐影响四类指标，推荐权重配置采用可拖动滑块。")
    b.h1("3 后端详细设计")
    b.h2("3.1 测评服务")
    b.table(["函数/对象", "职责"], [
        ["routes_assessments.py", "提供测评批次、题库、提交作答、错题与订正记录相关接口。"],
        ["assessment_service.py", "封装测评生成、作答评分、错题归档和订正记录处理逻辑。"],
        ["assessment.py", "定义测评题目、作答、错题、订正等数据结构。"],
    ], "测评服务详细设计表")
    b.h2("3.2 图解模型配置服务")
    b.p("diagram_model_config_service 负责读取和保存图解模型配置。系统同时检查业务开关和运行时可用性：只有 Spark TTI 与 HiDream 均已开放且可用，并且 allow_student_choice 为 true 时，学生端才显示模型选择框。")
    b.flow(["读取配置", "检查模型开关", "检查凭证与接口", "计算可选模型", "返回学生端"], "图解模型选择判定流程")
    b.h2("3.3 推荐算法")
    b.p("推荐采用可解释轻量混合推荐。系统先按阶段、知识点、资源状态召回候选资源，再根据知识点匹配、阶段适配、难度适配、学习偏好、行为反馈和多样性约束计算排序。")
    b.code_block(
        "for resource in candidate_resources:\n"
        "    score = 0\n"
        "    score += knowledge_match(resource, profile) * w_knowledge\n"
        "    score += stage_match(resource, current_stage) * w_stage\n"
        "    score += difficulty_match(resource, profile) * w_difficulty\n"
        "    score += preference_match(resource, profile) * w_preference\n"
        "    score += behavior_adjust(resource, behaviors)\n"
        "    score -= negative_feedback_penalty(resource, feedbacks)\n"
        "ranked = diversity_rerank(candidate_resources, score)",
        "推荐排序伪代码",
    )
    b.table(["特征", "计算依据", "影响"], [
        ["知识点匹配", "资源知识点与学生薄弱点重合度", "提高薄弱点相关资源排序"],
        ["阶段适配", "资源目标阶段与当前阶段", "优先当前阶段资源"],
        ["难度适配", "题目/资源难度与基础水平", "避免过难或过易"],
        ["偏好匹配", "图解、练习、案例等偏好", "提高学生接受度"],
        ["负反馈冷却", "学生拒绝或不感兴趣记录", "冷却期内降低排序"],
    ], "推荐特征设计表")
    b.h2("3.4 学习评估")
    b.p("学习评估采用 BKT-lite 风格轻量规则，将练习表现、正式测评、延迟保持、迁移能力和教师干预前后测共同用于估算知识点掌握度。学生端只展示趋势和建议，教师端展示热力和干预效果，管理端展示业务治理指标。")
    b.h2("3.5 关键接口详细设计")
    b.table(["接口", "请求要点", "响应要点", "异常处理"], [
        ["/api/resources/{id}/diagram-stream", "资源 ID、provider", "进度事件、图解地址、错误信息", "provider 不可用时返回明确错误并回退默认模式"],
        ["/api/assessments/*", "测评批次、题目、答案", "得分、错题、订正状态", "未答题由前端拦截，后端保留校验"],
        ["/api/evaluation/report", "学生画像 ID", "趋势、建议、掌握度摘要", "样本不足时展示提示而非伪曲线"],
        ["/api/agents/tasks/*", "任务类型、参数", "task_id、步骤状态、历史记录", "支持失败重试和历史回放"],
    ], "关键接口详细设计表")
    b.h1("4 数据结构设计")
    b.table(["实体", "字段示例", "关系"], [
        ["Profile", "id、基础水平、薄弱点、偏好", "一名学生对应一个或多个画像版本"],
        ["Resource", "id、类型、阶段、内容、元数据", "资源可关联推荐事件和学习行为"],
        ["Question", "题干、选项、答案、难度、知识点", "题目属于题库并进入测评批次"],
        ["AnswerRecord", "学生、题目、答案、是否正确、用时", "作答记录用于评分和错题本"],
        ["Intervention", "学生、原因、知识点、资源、截止时间", "教师创建，学生确认和回执"],
    ], "核心实体字段表")
    b.h1("5 详细流程设计")
    b.flow(["答题提交", "自动评分", "识别错题", "生成反馈", "加入错题本", "教师查看订正"], "测评与错题本详细流程")
    b.flow(["教师编辑任务", "学生接收通知", "学生确认执行", "完成回执", "复测批次", "干预增益统计"], "教师干预详细流程")
    b.h1("6 异常处理设计")
    b.table(["异常场景", "处理策略"], [
        ["LLM 不可用", "回退模板生成或知识检索兜底。"],
        ["HiDream 未开通", "判定 hidream_available=false，学生端回退 Spark TTI。"],
        ["测评存在未答题", "前端阻止交卷并提示未答题数量。"],
        ["资源生成失败", "展示失败原因和重试状态，保留已有资源。"],
        ["越权访问", "按登录身份限制数据范围并返回错误。"],
    ], "异常处理策略表")
    b.h1("7 编码规范")
    b.bullets([
        "遵循 KISS、DRY、YAGNI 和单一职责原则。",
        "前端页面中文文案统一，避免中英文混杂。",
        "后端服务逻辑优先放入 service 层，路由层保持薄封装。",
        "文档、源码、配置均采用 UTF-8 编码。",
    ])
    b.save("03-详细设计说明书.docx")


def build_test_report():
    b = DocBuilder(PROJECT_NAME, "测试报告")
    add_revision_record(b.doc, "测试报告")
    add_approval_info(b.doc)
    b.h1("1 测试概述")
    b.p("本测试报告用于记录智学多体平台在当前版本下的功能、接口、构建、编码和演示链路验证结果。测试范围覆盖学生端、教师端、管理端、后端接口、文档编码和前端构建。")
    b.h1("2 测试依据")
    b.bullets([
        "软件需求规格说明书。",
        "概要设计说明书与详细设计说明书。",
        "GB/T 9386-2008《计算机软件测试文档编制规范》。",
        "项目测试说明书、三端业务整改验收表和赛题要求映射表。",
    ])
    b.h1("3 测试环境")
    b.table(["项目", "配置"], [
        ["操作系统", "Windows 开发环境"],
        ["前端", "React 18、Vite、TypeScript、TailwindCSS"],
        ["后端", "FastAPI、SQLAlchemy、SQLite"],
        ["浏览器", "Chromium 内核浏览器"],
        ["模型能力", "OpenAI 兼容 LLM、Spark TTI、HiDream 可选配置"],
    ], "测试环境表")
    b.h1("4 测试范围")
    b.table(["测试类别", "测试内容"], [
        ["学生端功能", "画像、路径、资源、测评、错题本、评估、个人中心。"],
        ["教师端功能", "学生管理、班级热力、干预任务、测评管理、订正记录。"],
        ["管理端功能", "业务治理、模型配置、日志详情、智能体监控。"],
        ["接口功能", "资源、测评、评估、智能体、图解模型配置接口。"],
        ["非功能", "UTF-8 编码、构建检查、异常提示、降级策略。"],
    ], "测试范围表")
    b.h1("5 测试用例与结果")
    b.table(["编号", "测试项", "操作步骤", "预期结果", "结果"], [
        ["TC-01", "学生端图解模型选择", "配置 Spark TTI 和 HiDream 后进入学习资源", "思维导图资源显示模型下拉框", "通过"],
        ["TC-02", "未答题交卷拦截", "测评中心留空部分题目后提交", "弹出提醒且不能直接交卷", "通过"],
        ["TC-03", "错题本自动加入", "完成测评并提交", "错题进入错题本，反馈确认后不重复显示", "通过"],
        ["TC-04", "教师反馈已读", "学生在个人中心点击反馈已读", "该条反馈从页面隐藏", "通过"],
        ["TC-05", "教师干预通知", "教师创建干预任务", "学生个人中心可看到任务", "通过"],
        ["TC-06", "管理端业务治理", "打开管理端业务治理", "展示四类答辩主线指标", "通过"],
        ["TC-07", "前端构建", "执行 npm run build", "TypeScript 编译和 Vite 构建成功", "通过"],
        ["TC-08", "UTF-8 检查", "执行编码检查脚本", "所有检查文本文件均为 UTF-8", "通过"],
    ], "测试用例执行结果表")
    b.h1("6 测试统计")
    b.table(["统计项", "数量", "说明"], [
        ["计划测试项", "8", "覆盖学生端、教师端、管理端、构建和编码检查。"],
        ["通过测试项", "8", "当前列出的核心演示链路均通过。"],
        ["未通过测试项", "0", "未发现阻塞答辩演示的问题。"],
        ["已关闭缺陷", "4", "主要为页面对齐、配置说明和管理端信息密度问题。"],
        ["遗留风险", "2", "外部 API 稳定性与真实大规模数据样本仍需现场准备。"],
    ], "测试统计表")
    b.h1("7 缺陷与处理")
    b.table(["缺陷编号", "问题描述", "处理结果"], [
        ["BUG-01", "学生端图解模型区域控件未完全对齐", "已调整为同一行并统一控件高度。"],
        ["BUG-02", "HiDream 业务开关已开但运行配置缺失", "已补充 .env 配置说明和本地运行配置。"],
        ["BUG-03", "管理端部分模块信息过多", "已精简为答辩主线业务驾驶舱。"],
        ["BUG-04", "日志管理右侧详情栏冗余", "已改为点击查看详情。"],
    ], "缺陷处理记录表")
    b.h1("8 测试结论")
    b.p("当前版本已通过主要演示链路测试，学生端、教师端、管理端核心闭环具备可演示性。系统在外部模型不可用时具备降级说明和默认稳定模式。建议答辩前准备固定演示数据，并提前完成 HiDream、LLM 和题库联调。")
    b.save("04-测试报告.docx")


def build_summary():
    b = DocBuilder(PROJECT_NAME, "项目总结报告")
    add_revision_record(b.doc, "项目总结报告")
    add_approval_info(b.doc)
    b.h1("1 项目概述")
    b.p("智学多体平台面向高校《数据结构》课程，围绕学生画像、学习路径、个性化资源、在线测评、错题本、学习评估、教师干预和管理治理，构建可演示、可追踪、可解释的个性化学习闭环。")
    b.h1("2 建设成果")
    b.table(["成果类别", "具体成果"], [
        ["学生端", "完成学习概览、我的画像、学习路径、学习资源、测评中心、学习评估、学习助手、个人中心、答辩演示。"],
        ["教师端", "完成学生管理、测评管理、题库上传、订正记录、干预任务、班级热力图。"],
        ["管理端", "完成业务治理、模型配置、安全监控、日志详情、智能体监控。"],
        ["算法与评估", "完成可解释轻量推荐、负反馈冷却、BKT-lite 学习评估和三端展示分工。"],
        ["文档与交付", "完成整改验收表、推荐评估技术方案、PPT 答辩设计方案和标准软件工程文档。"],
    ], "项目建设成果表")
    b.h1("3 关键创新点")
    b.bullets([
        "以学生画像作为路径、推荐、评估和干预的统一输入。",
        "多智能体协同生成学习资源，并支持任务状态、重试和回放。",
        "将测评中心、错题本和教师订正记录打通，形成学习证据链。",
        "管理端业务治理聚焦学习提升、干预效果、测评质量和推荐影响。",
        "图解生成支持 Spark TTI 与 HiDream 模型选择，并提供默认稳定模式降级。",
    ])
    b.h1("4 项目实施过程")
    b.flow(["需求分析", "业务整改", "前后端实现", "三端联调", "测试验证", "文档交付"], "项目实施过程")
    b.h1("5 分工与贡献")
    b.table(["工作方向", "主要内容", "贡献说明"], [
        ["前端实现", "学生端、教师端、管理端页面与交互整改", "完成三端业务闭环和答辩主线页面。"],
        ["后端实现", "测评、资源、评估、图解模型配置等服务", "支撑核心业务数据和接口联动。"],
        ["算法设计", "推荐策略、BKT-lite 评估、负反馈冷却", "保证推荐与评估可解释、可验收。"],
        ["测试与文档", "测试报告、设计文档、PPT 方案、验收表", "形成比赛提交材料和答辩证据。"],
    ], "项目分工与贡献表")
    b.h1("6 质量保证")
    b.p("项目通过前端构建、后端单元测试、UTF-8 编码检查、人工演示链路检查和文档对照表进行质量保证。代码变更遵循先读后写、最小必要修改和不提交无关生成产物的原则。")
    b.table(["质量活动", "结果"], [
        ["前端构建", "npm run build 通过。"],
        ["UTF-8 检查", "检查文本文件均为有效 UTF-8。"],
        ["演示链路检查", "画像、路径、资源、测评、评估、干预、治理链路可讲解。"],
        ["文档补齐", "已形成标准软件工程文档和答辩 PPT 设计方案。"],
    ], "质量保证活动表")
    b.h1("7 交付物清单")
    b.table(["交付物", "路径/说明"], [
        ["源码", "backend、frontend、scripts 目录。"],
        ["部署材料", "README.md、docs/部署说明.md、install/start/pack 脚本。"],
        ["答辩材料", "docs/PPT答辩设计方案.md、docs/答辩演示主线与截图表.md。"],
        ["工程文档", "需求规格说明书、概要设计、详细设计、测试报告、项目总结报告。"],
        ["验收材料", "三端业务整改验收表、赛题映射表、推荐算法与学习评估技术方案。"],
    ], "项目交付物清单")
    b.h1("8 当前不足与后续计划")
    b.table(["方向", "当前不足", "后续计划"], [
        ["推荐算法", "当前为轻量混合推荐", "积累样本后接入协同过滤、序列推荐和知识追踪推荐。"],
        ["学习评估", "当前为 BKT-lite 规则", "引入严格 BKT/IRT、题目区分度和信度分析。"],
        ["多模态", "图解能力较完整，视频自动生成仍可增强", "接入视频/动画生成链路。"],
        ["班级模型", "真实教学班、助教、临时授权模型仍可扩展", "补充完整班级权限和越权自动化测试。"],
        ["数据规模", "演示数据规模有限", "导入更多真实题库、学习行为和课程资料。"],
    ], "不足与后续计划表")
    b.h1("9 总结")
    b.p("本项目已经从单点功能整改为围绕学生学习提升的三端协同系统。其价值不只在于生成资源，而在于把画像、推荐、测评、错题、评估和教师干预连接成可解释闭环。后续可在真实课程和长期学习数据基础上进一步增强算法严谨性和教学治理能力。")
    b.save("05-项目总结报告.docx")


def main():
    build_srs()
    build_hld()
    build_lld()
    build_test_report()
    build_summary()
    print(OUTPUT_DIR.as_posix())


if __name__ == "__main__":
    main()
