import { expect } from "playwright/test";
import { ISOLATED } from "../src/isolation";
import { test } from "./site-fixture";

test.use({ serviceWorkers: "allow" });

for (const slug of ISOLATED)
    test(`${slug} reloads once into an isolated page on a first visit and after a hard reload, and never loops`, async ({
        context,
        page,
    }) => {
        let loads = 0;
        page.on("framenavigated", () => loads++);
        const isolated = () => page.waitForFunction(() => crossOriginIsolated);
        await page.goto(`/shallot/${slug}/`, { waitUntil: "commit" });
        await isolated();
        expect(loads).toBe(2);

        const devtools = await context.newCDPSession(page);
        await page.clock.setFixedTime(Date.now() + 60_000);
        await devtools.send("Page.reload", { ignoreCache: true });
        await expect.poll(() => loads).toBe(4);
        await isolated();
        expect(loads).toBe(4);

        await page.clock.setFixedTime(Date.now() + 120_000);
        await devtools.send("Network.enable");
        await devtools.send("Network.setBypassServiceWorker", { bypass: true });
        await page.reload();
        await expect.poll(() => loads).toBe(6);
        await page.waitForLoadState("networkidle");
        expect(loads).toBe(6);
        expect(await page.evaluate(() => crossOriginIsolated)).toBe(false);
    });
