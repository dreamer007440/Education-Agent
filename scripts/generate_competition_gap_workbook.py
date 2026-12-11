from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side


OUTPUT_PATH = Path("docs/赛题模块化修改清单.xlsx")


SUMMARY_ROWS = [
    [
        "P0",
        "先修复全站中文乱码与 UTF-8 一致性，再补强资源类型、答疑多模态、演示链路和文档交付。",
        "直接影响评委第一观感、核心功能完整度与可演示性。",
    ],
    [
        "P1",
        "强化多智能体协同可解释性、学习效果评估量化、知识库管理与课程扩展能力。",
        "提升功能实现与技术要求得分，增强系统深度。",
    ],
    [
        "P2",
        "补充教师/管理员视角、运维配置体验、截图点位联动与材料自动化。",
        "提升答辩效率与交付规范性，但不阻塞核心演示。",
    ],
]


DETAIL_ROWS = [
    [
        "全局基础",
        "P0",
        1,
        "中文编码与文案一致性",
        "前端多处中文文案已出现乱码，文档也存在编码异常，直接影响演示与评审阅读。",
        "统一修复 `frontend/src/App.tsx`、`frontend/src/i18n.tsx`、`docs/*.md` 的编码与中文文案，确保全部文件为 UTF-8；补充编码检查脚本覆盖前端与文档目录。",
        "非功能要求：界面清晰、交互无明显错误；初赛提交要求：材料完整规范。",
        "高",
        "解决第一印象风险，避免页面与文档失分。",
        "frontend/src/App.tsx、frontend/src/i18n.tsx、docs/部署说明.md、docs/UTF8专项检查说明.md",
    ],
    [
        "全局基础",
        "P0",
        2,
        "首页与全局导航口径统一",
        "现有模块较多，但比赛口径需要突出“画像-路径-资源-答疑-评估-多智能体”的主链路。",
        "统一首页、导航标题、模块说明和角标文案，避免出现功能名、页面名、答辩话术不一致；首页增加“赛题能力总览”与“当前演示建议顺序”区块。",
        "评分项：创新价值与实用性、PPT/演示效果。",
        "中",
        "提升答辩叙事效率，让评委更快理解系统闭环。",
        "frontend/src/pages/HomePage.tsx、frontend/src/i18n.tsx、docs/系统功能说明-评委精简版.md",
    ],
    [
        "学生画像",
        "P0",
        1,
        "对话式画像构建结果强化",
        "已支持对话式画像与字段置信度，但“满足赛题 6 个以上维度”这一点需要更显性展示。",
        "在画像结果区显式展示维度数量、提取来源、最近更新时间；对关键维度加上“知识基础、认知风格、易错点、目标、偏好、投入时间”等标签汇总卡片。",
        "基本功能 1：对话式学习画像自主构建，且不少于 6 个维度。",
        "中",
        "把已有能力转化为可见证据，减少口头解释成本。",
        "frontend/src/pages/ProfilePage.tsx、backend/app/api/routes_profile_ai.py",
    ],
    [
        "学生画像",
        "P1",
        2,
        "画像动态更新证据链",
        "当前有更新日志，但“随学随新”的持续演化证据还不够突出。",
        "增加“画像版本对比”视图，展示前后变化字段、触发来源（行为记录/答疑/测试）、更新时间与影响到的路径资源。",
        "基本功能 1：支持画像随学随新。",
        "中",
        "增强动态画像说服力，体现系统智能性。",
        "frontend/src/pages/ProfilePage.tsx、backend/tests/test_profile_behavior_update.py",
    ],
    [
        "多智能体协同",
        "P0",
        1,
        "多智能体角色分工可视化增强",
        "已有智能体任务页，但需更直观对应赛题“不同角色协作完成至少 5 类资源”的要求。",
        "在智能体页增加“角色-输入-输出-产物-失败兜底”总览表；明确画像、检索、规划、生成、评估五类智能体职责，并与资源产物建立可点击关联。",
        "基本功能 2：多智能体协同的资源生成。",
        "高",
        "直接提升赛题契合度与架构可解释性。",
        "frontend/src/pages/AgentsPage.tsx、backend/app/services/agent_workflow_service.py、docs/多智能体编排说明.md",
    ],
    [
        "多智能体协同",
        "P1",
        2,
        "任务回放与失败重试证据加强",
        "已有 start/get/retry/history，但答辩时还可进一步突出稳定性和工程能力。",
        "补充每一步耗时、重试原因、最终状态统计；支持按最近一次任务快速回放；在演示脚本中加入“失败后重试成功”的备用链路。",
        "非功能要求：响应时间合理、过程可追踪。",
        "中",
        "增强工程可靠性与评委信任感。",
        "frontend/src/pages/AgentsPage.tsx、backend/tests/test_agent_task_retry.py、docs/演示脚本.md",
    ],
    [
        "资源生成中心",
        "P0",
        1,
        "补齐并显式展示至少 5 类个性化资源",
        "现有资源类型较丰富，但需要明确映射赛题要求中的 PPT、题库、视频/动画、案例、讲义等类型。",
        "在资源中心固定展示资源类型矩阵，至少覆盖课程讲义、练习题、思维导图、拓展阅读、代码案例；如现有 PPT 提纲与视频草稿未前台显著展示，需要补齐入口与状态展示。",
        "基本功能 2：至少 5 种类型个性化资源生成。",
        "高",
        "直接关系核心功能要求是否被评委感知到。",
        "frontend/src/pages/ResourcesPage.tsx、frontend/src/resourceTypeLabels.ts、backend/app/api/routes_resources.py",
    ],
    [
        "资源生成中心",
        "P0",
        2,
        "多模态资源成品化展示",
        "已有图解和视频草稿能力，但如果只展示草稿/状态，评委会认为完成度不足。",
        "为图解提供稳定预览卡片，为视频草稿增加“分镜-旁白-适用对象-知识点”一体化视图；如暂时不能直接生成视频，需明确写成“教学视频脚本/分镜成品”。",
        "基本功能 2、可选加分项 4：多模态学习内容生成。",
        "中",
        "提升完成度，形成可感知的多模态成果。",
        "frontend/src/pages/ResourcesPage.tsx、backend/app/services/multimodal_asset_service.py",
    ],
    [
        "资源生成中心",
        "P1",
        3,
        "资源推荐理由与画像信号绑定",
        "已存在推荐说明，但“为什么推荐给当前学生”还可以更结构化。",
        "每条资源增加画像命中信号、阶段目标、知识证据数量、适配原因四项字段，支持一眼看出个性化依据。",
        "基本功能 3：基于画像实现精准推送。",
        "中",
        "增强个性化可信度与可解释性。",
        "frontend/src/pages/ResourcesPage.tsx、frontend/src/resourceReview.ts",
    ],
    [
        "学习路径",
        "P0",
        1,
        "路径规划与资源推送联动强化",
        "现有阶段路径和本阶段推荐资源已具备基础，但需要更清晰呈现动态规划逻辑。",
        "增加“路径生成依据”面板，展示输入画像、当前短板、阶段目标、推荐资源数量；在路径页直接显示本阶段资源覆盖情况与下一步动作。",
        "基本功能 3：个性化学习路径规划和资源推送。",
        "高",
        "把已有功能串成闭环，突出系统智能调度。",
        "frontend/src/pages/LearningPathPage.tsx、backend/app/services/generation_service.py",
    ],
    [
        "学习路径",
        "P1",
        2,
        "学习行为驱动的动态调优证据",
        "行为记录和路径调优已有实现，但页面证据可以更强。",
        "增加调优前后对比卡片，展示行为触发条件、调整原因、资源替换情况、画像联动更新结果。",
        "可选加分项 5：根据行为与反馈持续优化学习方案。",
        "中",
        "强化“因材施教”的动态优化亮点。",
        "frontend/src/pages/LearningPathPage.tsx、backend/tests/test_learning_cycle_service.py",
    ],
    [
        "知识库与答疑",
        "P0",
        1,
        "多模态答疑形态补强",
        "当前知识答疑以文本和图解为主，距离赛题“文字、图解、短视频讲解等多样化解答形式”还有提升空间。",
        "在知识助手页增加“文本解答 / 图解说明 / 视频讲解草稿”切换；至少保证文本+图解稳定，视频讲解可先落为脚本或讲解提纲。",
        "可选加分项 4：多模态答疑解惑服务。",
        "高",
        "直接补强加分项，提升 AI 味道与展示效果。",
        "frontend/src/pages/KnowledgePage.tsx、backend/app/api/routes_knowledge.py",
    ],
    [
        "知识库与答疑",
        "P0",
        2,
        "防幻觉与证据引用显性化",
        "已有引用来源、审查轨迹和降级原因，但需要更贴合赛题非功能要求。",
        "把“答案依据、证据数量、置信度、降级原因、安全状态”固定显示在答疑结果顶部；无证据时明确提示而不是给出强结论。",
        "非功能要求 3：完善的防幻觉与内容安全过滤机制。",
        "高",
        "提升技术可信度，符合评委对大模型系统的重点关注。",
        "frontend/src/pages/KnowledgePage.tsx、backend/app/services/knowledge_service.py、backend/app/services/safety_service.py",
    ],
    [
        "知识库与答疑",
        "P1",
        3,
        "课程知识库覆盖面扩展",
        "当前聚焦数据结构课程，赛题允许具体课程切入，但若想提高泛化说服力，可增加课程切换样例。",
        "至少补一门完整课程的知识库样例，哪怕只做到最小可演示集；在管理员页显示课程数量、文档数量和覆盖章节。",
        "实现条件：需自建至少一门完整高校专业课程的初始知识库。",
        "中",
        "增强系统适配性和可推广价值。",
        "frontend/src/pages/AdminKnowledgePage.tsx、data/raw、docs/知识库导入说明.md",
    ],
    [
        "学习评估",
        "P1",
        1,
        "学习效果评估量化增强",
        "已有评估报告、趋势与闭环状态，但“多维度、精准评估”还可做得更量化。",
        "补充前测/后测、资源使用、行为参与度、知识掌握度、建议动作五个维度的评分卡；增加评估分数变化和建议优先级。",
        "可选加分项 5：多维度、精准评估学习效果。",
        "中",
        "提升评估模块得分与闭环完整度。",
        "frontend/src/pages/EvaluationPage.tsx、backend/app/api/routes_evaluation.py",
    ],
    [
        "学习评估",
        "P1",
        2,
        "评估结果反哺资源与路径的链路可见",
        "当前闭环状态有展示，但反推到具体调整动作还可更直观。",
        "在评估页增加“已触发的画像更新、路径调优、资源再推送”时间线，并支持跳转到对应页面。",
        "基本功能 3、可选加分项 5：持续优化学习方案。",
        "中",
        "让学习闭环更完整，便于答辩讲故事。",
        "frontend/src/pages/EvaluationPage.tsx、frontend/src/behaviorTracking.ts",
    ],
    [
        "界面交互",
        "P0",
        1,
        "符合现代 AI 产品交互规范",
        "系统已有流式输出与卡片化，但部分页面信息密度较高，可能影响比赛演示效率。",
        "统一流式状态、空态、错误态、结果态的视觉结构；重点页面增加步骤提示、可展开证据、卡片化分区，保留现有整体风格但提升清晰度。",
        "非功能要求 1：符合现代 AI 产品交互规范。",
        "高",
        "提升演示观感和评委操作理解成本。",
        "frontend/src/styles.css、frontend/src/pages/ResourcesPage.tsx、frontend/src/pages/KnowledgePage.tsx",
    ],
    [
        "界面交互",
        "P1",
        2,
        "响应效率与过程反馈优化",
        "已有流式能力，但部分耗时操作需要更稳定的进度反馈和结束提示。",
        "所有生成型操作统一增加阶段进度、预估结果、失败重试提示与完成提醒，避免长时间白屏或用户不知当前状态。",
        "非功能要求 4：响应时间合理，提供进度追踪或流式呈现。",
        "中",
        "改善实际使用体验，减少演示失误风险。",
        "frontend/src/hooks/useKnowledgeStream.ts、frontend/src/pages/ResourcesPage.tsx、frontend/src/pages/KnowledgePage.tsx",
    ],
    [
        "管理后台",
        "P1",
        1,
        "知识库管理页比赛化改造",
        "后台已能上传、预览、重建索引，但目前更偏工具页。",
        "增加“当前课程覆盖概况、文档类型分布、最近导入记录、可演示操作建议”，让后台页也成为答辩资产，而不是单纯配置页。",
        "基本功能 2、实现条件、文档要求。",
        "中",
        "提升后台页面在答辩中的存在感和实用性证明。",
        "frontend/src/pages/AdminKnowledgePage.tsx、frontend/src/pages/AdminDashboardPage.tsx",
    ],
    [
        "文档交付",
        "P0",
        1,
        "比赛文档与系统页面口径统一",
        "现有文档较齐全，但有乱码风险，且部分口径可能和当前页面不完全同步。",
        "统一修订 README、系统功能说明、部署说明、测试说明、赛题映射表、演示脚本、答辩口播提纲；确保功能名称、页面名称、截图名称一致。",
        "文档及其他要求、评分项：配套文档丰富度。",
        "高",
        "直接提升文档分与答辩稳定性。",
        "README.md、docs/系统功能说明.md、docs/部署说明.md、docs/演示脚本.md",
    ],
    [
        "文档交付",
        "P0",
        2,
        "AI Coding 与开源合规说明固化",
        "已有合规文档，但比赛截图明确要求若使用 AI Coding 工具，需要给出相关说明。",
        "补充“使用了哪些 AI 工具、用于哪些环节、最终由人工审查测试”的标准模板，并同步到 README、合规说明和提交材料说明。",
        "初赛提交要求 6、非功能要求 2。",
        "中",
        "避免合规失分，提升提交规范性。",
        "docs/开源与AI工具合规说明.md、README.md",
    ],
    [
        "演示与答辩",
        "P0",
        1,
        "7 分钟演示链路重排",
        "现有页面多，若不控制顺序容易分散注意力。",
        "按“首页总览 -> 画像 -> 路径 -> 资源流式生成 -> 知识答疑 -> 智能体回放 -> 评估闭环 -> 后台知识库”重排演示脚本，并为每一步绑定截图点位和备选话术。",
        "评分项：PPT/演示视频效果；初赛提交要求 1、3。",
        "高",
        "直接提升演示完成度和说服力。",
        "docs/演示脚本.md、docs/答辩口播提纲-7分钟.md、docs/验收截图点位清单.md",
    ],
    [
        "演示与答辩",
        "P1",
        2,
        "PPT 与系统证据链一一对应",
        "仓库已有赛题映射文档，但可以进一步直接服务 PPT 编排。",
        "把每个赛题要求对应的页面入口、接口路由、代码位置、测试文件、截图文件名整理成统一索引，在 PPT 中形成附录或备注页。",
        "评分项：创新价值、功能实现、配套文档丰富度。",
        "中",
        "提升问答时的查证速度与专业度。",
        "docs/赛题要求映射表.md、docs/赛题要求映射表-增强版.md",
    ],
    [
        "测试与稳定性",
        "P1",
        1,
        "围绕赛题链路补齐回归测试",
        "后端已有多项测试，但前端与端到端对“比赛核心链路”的覆盖还可加强。",
        "新增围绕画像创建、资源流式生成、知识问答引用、安全降级、多智能体重试的回归清单；前端至少补关键页烟雾测试或演示数据快照。",
        "评分项：功能实现与技术要求；非功能要求 4。",
        "中",
        "减少演示翻车风险，体现工程成熟度。",
        "backend/tests、frontend/tests/e2e、docs/测试说明书.md",
    ],
]


def set_column_widths(worksheet, widths):
    for column, width in widths.items():
        worksheet.column_dimensions[column].width = width


def style_header(row):
    fill = PatternFill("solid", fgColor="1F4E78")
    font = Font(color="FFFFFF", bold=True)
    for cell in row:
        cell.fill = fill
        cell.font = font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


def style_body(worksheet):
    thin = Side(style="thin", color="D9E2F3")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for row in worksheet.iter_rows():
        for cell in row:
            cell.border = border
            cell.alignment = Alignment(vertical="top", wrap_text=True)


def apply_priority_fill(cell, priority):
    fills = {
        "P0": "FCE4D6",
        "P1": "FFF2CC",
        "P2": "E2F0D9",
    }
    cell.fill = PatternFill("solid", fgColor=fills.get(priority, "FFFFFF"))
    cell.font = Font(bold=True)
    cell.alignment = Alignment(horizontal="center", vertical="center")


def build_workbook():
    workbook = Workbook()

    summary = workbook.active
    summary.title = "总体结论"
    summary.append(["优先级", "总体建议", "原因"])
    for row in SUMMARY_ROWS:
        summary.append(row)
    style_header(summary[1])
    style_body(summary)
    set_column_widths(summary, {"A": 10, "B": 72, "C": 36})
    summary.freeze_panes = "A2"

    detail = workbook.create_sheet("模块修改清单")
    detail_headers = [
        "模块",
        "优先级",
        "模块内排序",
        "修改项",
        "当前项目情况/差距",
        "建议修改内容",
        "对应赛题要求",
        "实施难度",
        "预期收益",
        "涉及页面/文件",
    ]
    detail.append(detail_headers)
    for row in DETAIL_ROWS:
        detail.append(row)
    style_header(detail[1])
    style_body(detail)
    set_column_widths(
        detail,
        {
            "A": 14,
            "B": 10,
            "C": 10,
            "D": 24,
            "E": 34,
            "F": 48,
            "G": 34,
            "H": 10,
            "I": 28,
            "J": 46,
        },
    )
    detail.freeze_panes = "A2"

    for row in range(2, detail.max_row + 1):
        apply_priority_fill(detail[f"B{row}"], detail[f"B{row}"].value)

    note = workbook.create_sheet("使用说明")
    note.append(["说明项", "内容"])
    notes = [
        ["用途", "本表用于按照比赛要求对当前项目做模块化整改排期，优先服务初赛演示、答辩与提交材料。"],
        ["排序规则", "先按模块分组，再按优先级 P0/P1/P2 与模块内排序号排列；P0 表示建议优先完成。"],
        ["建议执行顺序", "先处理全局编码与文档口径，再做核心链路：画像、路径、资源、答疑、多智能体、评估。"],
        ["答辩使用方法", "可以直接按“模块 -> 修改项 -> 对应赛题要求 -> 预期收益”四列做汇报，也可以筛选 P0 形成短期冲刺清单。"],
    ]
    for row in notes:
        note.append(row)
    style_header(note[1])
    style_body(note)
    set_column_widths(note, {"A": 18, "B": 110})
    note.freeze_panes = "A2"

    workbook.save(OUTPUT_PATH)


if __name__ == "__main__":
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    build_workbook()
    print(OUTPUT_PATH.as_posix())
