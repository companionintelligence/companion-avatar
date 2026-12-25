/** Run against the production bundle with no microphone or account. */
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const out = resolve("output/playwright/tour");
mkdirSync(out, { recursive: true });
const web = resolve("apps/web");
const { preview } = await import(
  pathToFileURL(createRequire(resolve(web, "package.json")).resolve("vite"))
);
const server = await preview({
  root: web,
  build: { outDir: resolve(process.argv[2] ?? "apps/web/dist") },
  configFile: false,
  preview: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
});
const base = "http://127.0.0.1:" + server.httpServer.address().port;
const browser = await chromium.launch({
  channel: process.env.JUNE_CHROME === "1" ? "chrome" : undefined,
  args: [
    "--enable-unsafe-swiftshader",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const results = [];
try {
  for (const [name, width, height] of [
    ["compact-phone", 360, 740],
    ["phone", 393, 852],
    ["iphone-room", 402, 874],
    ["tablet", 820, 1180],
    ["desktop", 1366, 768],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      serviceWorkers: "block",
    });
    const errors = [],
      requested = new Set();
    page.setDefaultTimeout(Number(process.env.JUNE_TEST_TIMEOUT_MS ?? 45000));
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.ok()) requested.add(new URL(r.url()).pathname);
    });
    await page.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== base || u.pathname.startsWith("/api/")) {
        if (r.request().method === "POST")
          errors.push("Unexpected POST from unpaired tour");
        return r.abort();
      }
      return r.continue();
    });
    await page.addInitScript(() => {
      window.micRequests = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.micRequests++;
        throw new DOMException("No microphone", "NotAllowedError");
      };
    });
    const button = (name) =>
      page.getByRole("button", { name, exact: true }).first();
    try {
      await page.goto(base + "/?env=retrofutura", {
        waitUntil: "domcontentloaded",
      });
      await button("Continue").click();
      await page.getByText(/June · Scripted tour/).waitFor();
      await page.locator("canvas[data-renderer]").first().waitFor();
      await page.waitForFunction(() =>
        performance
          .getEntriesByType("resource")
          .some((r) => r.name.endsWith("Female_Adult_07.hd.glb")),
      );
      await page.getByLabel("Camera framing").selectOption("room");
      await page.getByLabel("Camera framing").selectOption("upper");
      for (const control of ["Play tour introduction", "Tape drives", "Green screen", "Room sound"]) {
        const b = await button(control).boundingBox();
        assert(
          b &&
            b.height >= 43 &&
            b.x >= 0 &&
            b.x + b.width <= width + 0.1 &&
            b.y >= 0 &&
            b.y + b.height <= height,
          control + " outside viewport or undersized",
        );
      }
      await button("Room sound").click();
      await button("Mute room").click();
      // Enter starts the pre-recorded welcome, Space cuts it off. The same
      // focused button changes action without needing to find a new target.
      await button("Play tour introduction").press("Enter");
      await page.waitForFunction(() =>
        performance.getEntriesByType("resource").some((r) => r.name.endsWith("june-06.mp3")),
      );
      await button("Stop tour audio").waitFor();
      assert(await button("Stop tour audio").evaluate((el) => el === document.activeElement));
      await page.keyboard.press("Space");
      await button("Replay tour answer").waitFor();
      await button("Tape drives").click();
      await page.waitForFunction(() =>
        performance
          .getEntriesByType("resource")
          .some((r) => r.name.endsWith("june-00.mp3")),
      );
      await page.waitForFunction(() =>
        document.body.textContent.includes("magnetic tape"),
      );
      await button("Green screen").click();
      await page.waitForFunction(() =>
        document.body.textContent.includes("phosphor"),
      );
      await page.getByLabel("Camera framing").selectOption("room");
      const chat = page.getByRole("region", { name: "Chat log" }).first();
      await button("Show Chat").click();
      await chat.waitFor();
      await chat
        .getByText(/phosphor/)
        .first()
        .waitFor();
      await page.waitForTimeout(450);
      const rect = await chat.boundingBox();
      assert(
        rect &&
          rect.height > 0 &&
          rect.x >= -1 &&
          rect.x + rect.width <= width + 1,
        "Chat must fit",
      );
      if (width < 1000) {
        const sheet = await chat.evaluate((log) => {
          const panel = log.parentElement.parentElement.getBoundingClientRect();
          return { top: panel.top, bottom: panel.bottom };
        });
        const input = await page.locator(".chat-input").first().boundingBox();
        const controls = await page.locator(".bay-console").boundingBox();
        assert(
          sheet.top >= height * 0.53 - 1 &&
            sheet.bottom <= input.y &&
            rect.height >= 38 &&
            rect.y > controls.y + controls.height &&
            rect.y + rect.height <= input.y,
          "Chat covers June, tour controls or composer " + JSON.stringify({sheet, rect, input, controls}),
        );
        await button("Tape drives").click({ trial: true, timeout: 10000 });
      }
      // Replaying the last response uses local files and adds no chat turn.
      await button("Replay tour answer").waitFor();
      const count = await chat.locator(":scope > *").count();
      const screenLine = () => performance.getEntriesByType("resource").filter((r) => r.name.endsWith("june-02.mp3")).length;
      const before = await page.evaluate(screenLine);
      assert(before >= 1, "Expected green screen recording");
      await button("Replay tour answer").click();
      await page.waitForFunction((n) =>
        performance.getEntriesByType("resource").filter((r) => r.name.endsWith("june-02.mp3")).length > n,
        before,
      );
      await button("Stop tour audio").click();
      await button("Replay tour answer").waitFor();
      assert.equal(await chat.locator(":scope > *").count(), count);
      assert.equal(await chat.getByText(/phosphor/).count(), 1);
      assert.equal(await page.evaluate(() => window.micRequests), 0);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (name === "desktop") {
        // Beside the gallery a smaller window has no room for the console and an open chat. The console makes way.
        for (const [width, height] of [[1024, 768], [900, 700]]) {
          await page.setViewportSize({ width, height });
          await button("Open the gallery").click();
          await page.getByRole("tab", { name: "Scenes" }).waitFor();
          await button("Show Chat").or(button("Hide Chat")).waitFor();
          if (await button("Show Chat").count()) await button("Show Chat").click();
          await page.locator(".bay-console").waitFor({ state: "hidden", timeout: 10000 });
          await button("Close the gallery").click();
          await page.locator(".bay-console").waitFor();
        }
      }
      assert(requested.has("/assets/environments/bay07-02.glb"));
      assert(requested.has("/assets/environments/bay07/june-00.mp3"));
      assert.deepEqual(errors, []);
      const row = {
        name,
        width,
        height,
        chat: rect,
        renderer: await page
          .locator("canvas[data-renderer]")
          .first()
          .getAttribute("data-renderer"),
      };
      results.push(row);
      console.log(JSON.stringify(row));
    } catch (error) {
      console.error(
        name,
        await page
          .locator("body")
          .innerText()
          .then((t) => t.slice(0, 500)),
        errors,
      );
      throw error;
    } finally {
      await page.screenshot({ path: resolve(out, name + ".png") });
      await page.close();
    }
  }
  writeFileSync(
    resolve(out, "tests.json"),
    JSON.stringify(results, null, 2) + "\n",
  );
} finally {
  await browser.close();
  await server.close();
}
