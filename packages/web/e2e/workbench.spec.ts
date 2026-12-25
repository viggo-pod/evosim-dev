import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.route("https://fonts.googleapis.com/**", route => route.abort());
  await context.route("**/db/session**", route => route.fulfill({ json: { ok: true, session: null } }));
});

test("命令跳转与全部布局切换", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  const layout = page.getByRole("combobox");
  await expect(layout.locator("option")).toHaveCount(15);
  await page.keyboard.press("Control+k");
  await page.getByText("转到：支付网关", { exact: true }).click();
  await expect(page).toHaveURL(/node=pay-gateway/);
  for (const value of await layout.locator("option").evaluateAll(items => items.map(item => item.getAttribute("value")!))) {
    await layout.selectOption(value);
    await expect(page).toHaveURL(new RegExp("layout=" + value));
    await expect(page.getByText("订单服务", { exact: true }).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("关闭中间标签后新建、拆窗和刷新互不覆盖", async ({ page, context }) => {
  await page.goto("/");
  const add = page.getByLabel("新建标签");
  await add.click();
  await add.click();
  await page.getByRole("button", { name: "视图 2" }).click({ button: "middle" });
  await add.click();
  const ids = await page.evaluate(() => JSON.parse(sessionStorage.getItem("evosim.tabs")!).tabs.map((t: {id: string}) => t.id));
  expect(new Set(ids).size).toBe(3);
  const popup = context.waitForEvent("page");
  await page.getByLabel("拆出").last().click();
  const child = await popup;
  await expect(child.getByLabel("关闭标签")).toHaveCount(1);
  await child.getByRole("combobox").selectOption("free");
  await child.reload();
  await expect(child.getByRole("combobox")).toHaveValue("free");
  await page.reload();
  await expect(page.getByLabel("关闭标签")).toHaveCount(2);
  await expect(page.getByRole("combobox")).toHaveValue("hierarchy");
});

test("迟到的会话响应不能覆盖新编辑", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/db/session/load", async route => {
    await gate;
    await route.fulfill({ json: { ok: true, session: { activeTab: "old", tabs: [
      { id: "old", layout: "mindmap", pinned: false, title: "旧视图", query: "" },
    ] } } });
  });
  await page.goto("/");
  await page.getByRole("combobox").selectOption("free");
  const loaded = page.waitForResponse("**/db/session/load");
  release();
  await (await loaded).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  await expect(page.getByRole("combobox")).toHaveValue("free");
});
