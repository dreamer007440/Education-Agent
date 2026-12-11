import { expect, test } from "@playwright/test";

test("resources page shows multimodal cards section", async ({ page }) => {
  await page.goto("/resources");
  await expect(page.getByText("个性化讲练测资源包中心")).toBeVisible();
  await expect(page.getByText("图片化覆盖率")).toBeVisible();
});
