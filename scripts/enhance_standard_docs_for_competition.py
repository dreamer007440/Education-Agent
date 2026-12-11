from __future__ import annotations

from pathlib import Path

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


DOC_DIR = Path("docs/标准软件工程文档")

BODY_FONT = "宋体"
HEADING_FONT = "黑体"
BODY_SIZE = Pt(10.5)
H1_SIZE = Pt(22)
H2_SIZE = Pt(15)
ACCENT = RGBColor(30, 64, 175)
HEADER_FILL = "DBEAFE"
MARKER = "文档专项优化：比赛要求对齐"


def set_run(run, font=BODY_FONT, size=BODY_SIZE, bold: bool | None = None, color=None):
    run.font.name = font
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), font)
    run.font.size = size
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color


def fmt_p(p, *, first_line=False, center=False):
    p.paragraph_format.line_spacing = 1.5
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(6)
    if first_line:
        p.paragraph_format.first_line_indent = Cm(0.74)
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER


def h1(doc, text):
    p = doc.add_paragraph(style="Heading 1")
    r = p.add_run(text)
    set_run(r, HEADING_FONT, H1_SIZE, True)
    p.paragraph_format.keep_with_next = True
    return p


def h2(doc, text):
    p = doc.add_paragraph(style="Heading 2")
    r = p.add_run(text)
    set_run(r, HEADING_FONT, H2_SIZE, True)
    p.paragraph_format.keep_with_next = True
    return p


def para(doc, text):
    p = doc.add_paragraph()
    fmt_p(p, first_line=True)
    r = p.add_run(text)
    set_run(r)
    return p


def bullets(doc, items):
    for item in items:
        p = doc.add_paragraph(style="List Bullet")
        fmt_p(p)
        r = p.add_run(item)
        set_run(r)


def set_cell_shading(cell, fill):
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
    for name, value in {"top": top, "start": start, "bottom": bottom, "end": end}.items():
        node = tc_mar.find(qn(f"w:{name}"))
        if node is None:
            node = OxmlElement(f"w:{name}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def table(doc, headers, rows, caption):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.autofit = True
    for i, header in enumerate(headers):
        cell = t.cell(0, i)
        cell.text = ""
        set_cell_shading(cell, HEADER_FILL)
        set_cell_margins(cell)
        p = cell.paragraphs[0]
        fmt_p(p, center=True)
        r = p.add_run(header)
        set_run(r, bold=True, color=ACCENT)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    for row in rows:
        cells = t.add_row().cells
        for i, value in enumerate(row):
            cell = cells[i]
            cell.text = ""
            set_cell_margins(cell)
            p = cell.paragraphs[0]
            fmt_p(p, center=(i == 0 or len(value) <= 8))
            r = p.add_run(value)
            set_run(r)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    p = doc.add_paragraph()
    fmt_p(p, center=True)
    r = p.add_run(caption)
    set_run(r, bold=True)


def flow(doc, steps, caption):
    t = doc.add_table(rows=1, cols=len(steps) * 2 - 1)
    t.style = "Table Grid"
    t.autofit = True
    for i, step in enumerate(steps):
        c = t.cell(0, i * 2)
        c.text = ""
        set_cell_shading(c, "EFF6FF")
        set_cell_margins(c)
        p = c.paragraphs[0]
        fmt_p(p, center=True)
        r = p.add_run(step)
        set_run(r, bold=True, color=ACCENT)
        if i < len(steps) - 1:
            c = t.cell(0, i * 2 + 1)
            c.text = ""
            set_cell_margins(c)
            p = c.paragraphs[0]
            fmt_p(p, center=True)
            r = p.add_run("→")
            set_run(r, bold=True, color=ACCENT)
    p = doc.add_paragraph()
    fmt_p(p, center=True)
    r = p.add_run(caption)
    set_run(r, bold=True)


def already_enhanced(doc):
    return any(MARKER in p.text for p in doc.paragraphs)


def add_marker(doc):
    h1(doc, MARKER)
    para(doc, "本节根据比赛文档要求补充需求层面与技术开发层面的系统化说明，重点呈现前沿 AI 技术在系统中的融合应用、智能体工程实现、开发测试部署流程、创新实践、用户体验提升策略以及数据和案例支撑。")


def enhance_srs(doc):
    add_marker(doc)
    h2(doc, "1 新时代大学生学习需求与应用场景分析")
    table(doc, ["学习需求", "具体表现", "系统响应"], [
        ["个性化", "学生基础、目标、时间投入和学习偏好差异明显，统一资源难以满足补弱需求。", "通过画像分析智能体建立基础水平、薄弱知识点、学习偏好和目标维度，驱动路径与资源推荐。"],
        ["即时反馈", "学生在练习和测评后需要快速知道错因、解析和下一步补救路径。", "测评中心提供交卷反馈，错题自动进入错题本，并联动学习评估生成复盘建议。"],
        ["可解释", "学生和教师都需要理解系统为什么推荐某个资源或触发干预。", "推荐理由由知识点匹配、阶段适配、难度适配、偏好和行为反馈共同生成。"],
        ["多模态", "数据结构知识抽象，单纯文本讲解不利于理解链表、树、图等结构。", "支持图解生成和学习助手问答，将抽象概念转换为可视化理解材料。"],
        ["持续提升", "学习不是一次性测验，而是学习、测评、复盘和干预的连续过程。", "构建画像、路径、资源、测评、错题、干预、复测和评估闭环。"],
    ], "表 X 新时代大学生学习需求与系统响应矩阵")
    h2(doc, "2 前沿 AI 技术与需求结合点")
    table(doc, ["AI 技术", "结合需求", "落地功能", "可验证证据"], [
        ["LLM", "开放式问答、画像分析、学习建议生成", "学习助手问答、AI 分析与建议、答辩演示智能体说明", "前端流式输出、模型配置页、问答/检索模式切换"],
        ["RAG", "课程内容可信检索和降低幻觉", "知识库检索模式、引用证据召回", "知识库导入说明、检索评测报告、学习助手检索模式"],
        ["多智能体", "复杂学习流程任务拆解", "画像、检索、路径、推荐、评估、干预智能体分工", "答辩演示协同工作流、智能体监控任务状态"],
        ["多模态生成", "抽象知识可视化", "Spark TTI / HiDream 图解生成", "学习资源页图解模型选择、生成资产"],
        ["知识追踪", "学习提升和薄弱点判断", "BKT-lite 学习评估、前后测增益、班级热力图", "学习评估页、教师端热力图、管理端业务治理"],
    ], "表 X 前沿 AI 技术与需求结合矩阵")
    h2(doc, "3 需求数据与案例支撑")
    bullets(doc, [
        "典型学生案例：基础薄弱学生在二叉树遍历、图最短路径等知识点上容易出现概念混淆，系统通过薄弱点画像召回讲义、练习、图解和复测任务。",
        "典型教师案例：教师可在班级矩阵热力图中发现某类知识点整体偏低，并创建结构化干预任务，学生端个人中心接收任务并完成复测。",
        "典型管理案例：管理员关注学习提升、教师干预效果、测评质量和推荐策略影响，避免展示样本不足的无效曲线。",
    ])


def enhance_hld(doc):
    add_marker(doc)
    h2(doc, "1 智能体总体架构设计")
    flow(doc, ["画像分析", "知识检索", "路径规划", "资源推荐", "学习评估", "教师干预"], "图 X 多智能体协同主流程")
    table(doc, ["智能体", "输入", "处理逻辑", "输出"], [
        ["画像分析智能体", "学生基础、目标、偏好、历史作答", "抽取维度并识别薄弱点", "画像摘要和 AI 建议"],
        ["知识检索智能体", "问题、知识点、课程资料", "关键词与向量召回并过滤证据", "知识片段和引用依据"],
        ["路径规划智能体", "画像、阶段目标、测评结果", "阶段拆解和路径调整", "学习路径、调整原因、历史记录"],
        ["资源推荐智能体", "画像、行为、资源元数据", "可解释打分和多样性重排", "推荐资源、推荐理由"],
        ["学习评估智能体", "练习、正式测、延迟测、迁移测", "BKT-lite 掌握度估算", "趋势、掌握度、提升结论"],
        ["教师干预智能体", "风险学生、薄弱知识点", "生成干预任务和复测批次", "教师任务、学生通知、增益结果"],
    ], "表 X 多智能体角色设计表")
    h2(doc, "2 用户界面与三端协同设计")
    table(doc, ["端", "界面重点", "体验策略"], [
        ["学生端", "学习概览、画像、路径、资源、测评中心、错题本、学习助手、个人中心", "减少无关统计，把任务、资源、测评和反馈放在清晰主线中。"],
        ["教师端", "学生列表、班级矩阵热力图、评测管理、干预编辑、订正记录", "学生列表置顶，风险和薄弱点可视化，干预字段结构化。"],
        ["管理端", "业务治理、模型配置、安全监控、日志详情、智能体监控", "只保留答辩主线指标，避免复杂授权治理和无样本曲线干扰。"],
    ], "表 X 三端界面与体验设计表")
    h2(doc, "3 系统集成与部署设计")
    flow(doc, ["前端构建", "后端服务", "数据库初始化", "知识库导入", "模型配置", "演示验收"], "图 X 系统集成与部署流程")
    para(doc, "系统采用 React + TypeScript + Vite 构建前端，FastAPI + SQLAlchemy 构建后端服务，默认 SQLite 支撑比赛演示，后续可迁移 PostgreSQL。外部 AI 能力采用 OpenAI 兼容接口和图像生成服务配置，模型不可用时提供默认模板与结构化降级。")


def enhance_lld(doc):
    add_marker(doc)
    h2(doc, "1 智能体详细实现方法")
    table(doc, ["环节", "实现方法", "异常处理"], [
        ["任务创建", "前端提交任务类型、上下文和参数，后端生成 task_id。", "参数缺失时返回可读错误并阻止无效任务进入队列。"],
        ["上下文组织", "按画像、知识点、资源、测评结果组织 Prompt 和检索条件。", "上下文不足时使用模板兜底并提示样本不足。"],
        ["模型调用", "LLM 支持流式输出；图解生成支持 Spark TTI 和 HiDream 选择。", "模型超时或未配置时进入降级策略。"],
        ["结构化解析", "将生成结果解析为建议、资源、路径、任务、反馈等结构化字段。", "解析失败时保留原文并记录日志。"],
        ["证据回写", "将资源曝光、点击、完成、负反馈、测评和复测结果写入学习证据链。", "写入失败时记录错误并保持前端可恢复。"],
    ], "表 X 智能体任务执行设计表")
    h2(doc, "2 前沿 AI 融合实现细节")
    table(doc, ["技术点", "关键实现", "工程约束"], [
        ["RAG", "课程文档切块、关键词检索、向量召回、证据回填。", "答辩时优先展示知识库检索模式，避免无依据生成。"],
        ["可解释推荐", "知识点匹配、阶段适配、难度适配、偏好匹配、行为修正、负反馈冷却。", "不夸大为深度推荐模型，突出可解释和可验收。"],
        ["BKT-lite", "融合练习、正式测、延迟测、迁移测和干预后增益。", "说明当前为轻量知识追踪规则，不等同完整 BKT/IRT。"],
        ["内容安全", "对用户输入和 AI 输出进行基础校验，后续可接安全拦截 API。", "模型异常、敏感内容和空结果均要有降级提示。"],
        ["多模态图解", "资源页可选择图像模型生成知识点图解。", "外部模型不可用时保留默认图解或 SVG 兜底。"],
    ], "表 X AI 融合实现细节表")
    h2(doc, "3 优化策略与用户体验提升")
    bullets(doc, [
        "学生端减少治理类复杂信息，只保留重点结论、下一步建议、任务入口和错题复盘。",
        "教师端强化班级热力、风险排序和干预任务编辑能力，让教师能从数据直接进入行动。",
        "管理端聚焦学习提升、干预效果、测评质量和推荐策略影响，避免展示暂不可靠的样本曲线。",
        "生成类功能全部提供加载状态、失败提示和降级结果，避免用户误以为系统卡死。",
    ])


def enhance_test(doc):
    add_marker(doc)
    h2(doc, "1 技术开发全流程测试覆盖")
    table(doc, ["阶段", "测试重点", "验收方式"], [
        ["需求验证", "检查需求是否覆盖学生、教师、管理员三端以及 AI 融合场景。", "需求矩阵、赛题映射表、答辩主线检查。"],
        ["开发验证", "检查前端页面、后端接口、数据库和模型配置是否联动。", "接口用例、构建检查、手工演示链路。"],
        ["智能体验证", "检查任务创建、运行、失败、重试、日志和监控。", "智能体监控页、任务状态、日志详情。"],
        ["部署验证", "检查启动脚本、依赖、数据库初始化和知识库导入。", "部署说明、启动脚本、环境变量检查。"],
        ["优化验证", "检查页面删减、布局对齐、加载动画、交互提示和反馈闭环。", "验收截图点位、人工走查、PNG 页面预览。"],
    ], "表 X 开发测试部署全流程验证表")
    h2(doc, "2 前沿 AI 功能专项测试")
    table(doc, ["测试对象", "测试内容", "通过标准"], [
        ["学习助手", "问答模式和检索模式切换，流式输出是否稳定。", "可输出答案；检索模式能返回课程依据。"],
        ["图解生成", "Spark TTI / HiDream 模型选择、失败降级。", "模型可选；失败时提示明确且页面不崩溃。"],
        ["推荐策略", "曝光、点击、完成、负反馈是否影响后续推荐。", "行为写入成功；推荐理由和排序发生可解释变化。"],
        ["学习评估", "三阶段趋势、掌握度、错题、复测增益。", "学生端展示重点结论，教师/管理端展示治理指标。"],
        ["教师干预", "任务编辑、通知到达、学生确认、复测和增益统计。", "学生个人中心可收到任务，教师端可查看回执与订正。"],
    ], "表 X AI 功能专项测试表")
    h2(doc, "3 UI 与可读性测试")
    bullets(doc, [
        "检查学生端导航顺序、测评中心布局、错题本入口、个人中心通知和学习资源筛选是否清晰。",
        "检查教师端学生列表置顶、评测管理题库上传、资源审核预览和班级热力图是否易理解。",
        "检查管理端业务治理是否聚焦答辩主线，不展示复杂授权治理和无样本效果曲线。",
        "检查 Word 标准文档是否完成 A4、边距、标题、正文、行距、图表编号、页码和 PNG 渲染 QA。",
    ])


def enhance_summary(doc):
    add_marker(doc)
    h2(doc, "1 创新实践总结")
    table(doc, ["创新方向", "实践内容", "项目价值"], [
        ["画像驱动闭环", "画像不只展示，而是驱动路径、资源、测评、评估和干预。", "让个性化学习具备持续调整能力。"],
        ["多智能体协同", "将画像、检索、规划、推荐、评估和干预拆成可观测任务。", "避免单点大模型问答，形成可解释流程。"],
        ["可解释推荐", "推荐理由来自真实特征打分和学生行为反馈。", "学生能理解推荐原因，教师和管理端能追踪效果。"],
        ["测评错题闭环", "考试、交卷反馈、错题本、订正记录、教师查看和复测增益打通。", "把测评从一次性结果变成持续改进依据。"],
        ["治理聚焦", "管理端只保留学习提升、干预效果、测评质量和推荐策略影响。", "突出答辩主线，减少无关复杂度。"],
    ], "表 X 项目创新实践总结表")
    h2(doc, "2 用户体验提升策略")
    bullets(doc, [
        "学生端：减少数据噪声，重点展示今日任务、推荐理由、错题复盘、下一步建议和个人中心通知。",
        "教师端：通过班级矩阵热力图和风险排序快速定位薄弱知识点，支持完整编辑干预任务字段。",
        "管理端：将复杂系统治理收敛为业务驾驶舱，服务答辩展示和教学管理决策。",
        "AI 交互：对分析建议、学习助手和图解生成使用流式输出、旋转加载和失败降级，提高等待过程的可感知性。",
    ])
    h2(doc, "3 深度与广度体现")
    para(doc, "项目深度体现在智能体任务链、RAG 检索增强、可解释推荐、BKT-lite 学习评估、测评错题闭环和教师干预增益分析；项目广度体现在学生端、教师端、管理端、知识库、题库、资源、日志、模型配置和业务治理等模块的协同覆盖。")


ENHANCERS = {
    "01-需求规格说明书.docx": enhance_srs,
    "02-概要设计说明书.docx": enhance_hld,
    "03-详细设计说明书.docx": enhance_lld,
    "04-测试报告.docx": enhance_test,
    "05-项目总结报告.docx": enhance_summary,
}


def optimize_doc(path: Path, enhancer):
    doc = Document(path)
    if already_enhanced(doc):
        print(f"skip: {path.name}")
        return
    enhancer(doc)
    tmp = path.with_suffix(".competition.tmp.docx")
    doc.save(tmp)
    tmp.replace(path)
    print(f"enhanced: {path}")


def main():
    for filename, enhancer in ENHANCERS.items():
        optimize_doc(DOC_DIR / filename, enhancer)


if __name__ == "__main__":
    main()
