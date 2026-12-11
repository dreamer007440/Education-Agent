from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side


OUTPUT_PATH = Path("三端业务整改验收清单.xlsx")


SHEETS = {
    "整改总览": [
        ["模块", "已完成内容", "页面入口", "主要证据文件", "验收方式"],
        ["学生端学习资源", "资源筛选、图解模型选择、推荐理由、来源引用", "学习资源", "frontend/src/pages/ResourcesPage.tsx", "选择思维导图资源，切换模型并生成图解"],
        ["学生端测评中心", "完整考试页、未答题拦截、交卷反馈、错题本自动加入", "测评中心", "frontend/src/pages/AssessmentCenterPage.tsx", "留空提交确认拦截，提交后查看错题本"],
        ["学生端个人中心", "教师反馈、通知任务、已读隐藏", "个人中心", "frontend/src/pages/PersonalCenterPage.tsx", "点击已读后反馈不再显示"],
        ["教师端测评管理", "题库管理、文档上传、订正记录查看", "教师端-测评管理", "frontend/src/pages/TeacherDashboardPage.tsx", "上传题库并查看学生订正"],
        ["教师端干预任务", "完整编辑干预字段、学生通知联动、完成回执", "教师端-学生管理", "frontend/src/pages/TeacherDashboardPage.tsx", "创建干预后学生端收到任务"],
        ["教师端班级热力", "班级知识点矩阵热力、风险排序、干预效果统计", "教师端-学生管理", "frontend/src/pages/TeacherDashboardPage.tsx", "查看热力图与风险学生"],
        ["管理端业务治理", "学习提升、干预效果、测评质量、推荐影响", "管理端-业务治理", "frontend/src/pages/AdminDashboardPage.tsx", "检查业务驾驶舱四条主线"],
        ["多模态图解", "Spark TTI 与 HiDream 双模型配置、默认稳定模式降级", "学习资源/模型配置", "backend/app/services/llm_service.py", "两个模型可用时学生端显示下拉框"],
    ],
    "三端联动": [
        ["步骤", "操作", "学生端变化", "教师端变化", "管理端变化", "必演示"],
        ["1", "学生查看推荐资源", "看到推荐理由和来源引用", "看到资源学习记录", "资源曝光/点击进入治理统计", "是"],
        ["2", "学生完成资源或负反馈", "后续推荐受影响", "学习进度与风险变化", "推荐影响指标更新", "是"],
        ["3", "学生完成测评", "交卷反馈和错题本更新", "查看错题订正记录", "测评质量和学习提升汇总", "是"],
        ["4", "教师创建干预", "个人中心收到任务", "干预任务进入列表", "干预效果进入驾驶舱", "是"],
        ["5", "学生执行干预/复测", "任务状态更新", "看到回执与增益", "干预效果统计变化", "是"],
        ["6", "管理员调整推荐权重", "后续资源排序变化", "推荐结果间接受影响", "策略配置生效", "可选"],
    ],
    "验收清单": [
        ["编号", "验收点", "通过标准", "备注"],
        ["A1", "中文与编码", "页面和文档无乱码", "UTF-8"],
        ["A2", "图解模型选择", "双模型可用时显示模型下拉框", "HiDream 需开启并开通能力"],
        ["A3", "未答题拦截", "未答题时不能直接交卷", "测评中心"],
        ["A4", "错题本联动", "交卷后错题自动进入错题本", "学生端"],
        ["A5", "反馈已读", "点击已读后该条反馈隐藏", "个人中心"],
        ["A6", "干预通知", "教师创建干预后学生可见", "三端协同"],
        ["A7", "订正记录", "教师可查看学生订正", "教师端"],
        ["A8", "业务治理聚焦", "管理端只保留答辩主线指标", "管理端"],
    ],
    "截图点位": [
        ["顺序", "页面", "截图重点", "建议文件名"],
        ["1", "学习概览", "今日任务与下一步动作", "01-学习概览-今日任务.png"],
        ["2", "我的画像", "AI 分析建议", "02-我的画像-AI建议.png"],
        ["3", "学习路径", "调整原因与历史记录", "03-学习路径-调整原因.png"],
        ["4", "学习资源", "图解生成模型选择", "04-学习资源-图解模型.png"],
        ["5", "测评中心", "考试页与错题本", "05-测评中心-错题本.png"],
        ["6", "教师端", "班级热力与干预编辑", "06-教师端-班级热力.png"],
        ["7", "管理端", "业务治理驾驶舱", "07-管理端-业务治理.png"],
        ["8", "答辩演示", "协同工作流", "08-答辩演示-协同工作流.png"],
    ],
}


def style_sheet(sheet):
    header_fill = PatternFill("solid", fgColor="0F766E")
    header_font = Font(color="FFFFFF", bold=True)
    thin = Side(style="thin", color="D9E2F3")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for row in sheet.iter_rows():
        for cell in row:
            cell.border = border
            cell.alignment = Alignment(vertical="top", wrap_text=True)
    for cell in sheet[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    sheet.freeze_panes = "A2"
    for column in sheet.columns:
        max_len = max(len(str(cell.value or "")) for cell in column)
        width = min(max(max_len + 4, 12), 42)
        sheet.column_dimensions[column[0].column_letter].width = width


def build_workbook():
    workbook = Workbook()
    default = workbook.active
    workbook.remove(default)
    for sheet_name, rows in SHEETS.items():
        sheet = workbook.create_sheet(sheet_name)
        for row in rows:
            sheet.append(row)
        style_sheet(sheet)
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    workbook.save(OUTPUT_PATH)
    print(OUTPUT_PATH.as_posix())


if __name__ == "__main__":
    build_workbook()
