import { expect, test } from "@playwright/test";

test("resources page exposes multimodal action buttons", async ({ page }) => {
  await page.goto("/resources");
  await expect(page.getByText("流式生成资源包")).toBeVisible();

  // 至少应出现一种多模态增强动作按钮（真实图解或短视频草稿）
  const diagramBtn = page.getByRole("button", { name: "生成真实图解（图像 API）" });
  const videoBtn = page.getByRole("button", { name: "生成短视频草稿" });
  const hasDiagram = (await diagramBtn.count()) > 0;
  const hasVideo = (await videoBtn.count()) > 0;
  expect(hasDiagram || hasVideo).toBeTruthy();
});
