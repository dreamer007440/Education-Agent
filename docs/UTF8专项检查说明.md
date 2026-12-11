# UTF-8 专项检查说明

## 目标

本项目按赛题要求统一采用 UTF-8 编码，避免中文源码、文档、导出文件与生成文件在不同评审环境下出现乱码。

## 已落实措施

1. 后端文本文件写入统一显式指定 `encoding="utf-8"`。
2. 前端导出 Markdown 时统一使用 `text/markdown;charset=utf-8`。
3. 新增 UTF-8 检查脚本：

```powershell
cd backend
python scripts/check_utf8.py
```

4. 检查范围覆盖以下常见文本文件类型：

- `.py`
- `.ts` / `.tsx`
- `.js` / `.jsx`
- `.json`
- `.md`
- `.txt`
- `.css`
- `.html`
- `.yml` / `.yaml`

## 建议答辩表述

- 项目源码、文档与导出材料统一按 UTF-8 管理。
- 在提交前执行 UTF-8 专项校验脚本，提前排除乱码风险。
- 对生成资产中的 Markdown / JSON / SVG 也保持 UTF-8 输出。
