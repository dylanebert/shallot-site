import { resolve } from "node:path";
import { expect } from "playwright/test";
import { root } from "../src/site";
import { readStamp } from "../src/site-stamp";
import { test } from "./site-fixture";

// The SDK loads only under the names the site is served at.
const staging = readStamp(resolve(root, "out/site"))?.mode.kind === "staging";
const origin = staging ? "https://shallot-staging.pages.dev" : "https://dylanebert.com";

interface RumEvent {
    type: string;
    vital?: { name: string };
    view: { url: string };
    _dd: { document_version?: number };
    context?: Record<string, number>;
}

for (const leave of ["closes", "hides"] as const)
    test(`a demo's view carries its frame summary when the page ${leave}, and no event per slow frame`, async ({
        context,
        page,
    }) => {
        test.setTimeout(60_000);
        const intake: string[] = [];
        await context.route("**/api/v2/rum?**", (route) => {
            intake.push(route.request().postData() ?? "");
            return route.fulfill({
                status: 202,
                headers: { "access-control-allow-origin": "*" },
            });
        });
        await context.route(`${origin}/**`, async (route) => {
            const { pathname } = new URL(route.request().url());
            const response = await route.fetch({ url: `http://127.0.0.1:4175${pathname}` });
            return route.fulfill({ response });
        });
        // A staging build reports only a marked visit.
        await page.goto(`${origin}/shallot/minimal/?rum_run=frames&rum_case=clean`);
        await page.waitForFunction(() => "addAction" in (window.DD_RUM ?? {}));
        await page.evaluate(async () => {
            const frame = () => new Promise(requestAnimationFrame);
            for (let i = 0; i < 3; i++) {
                await frame();
                const until = performance.now() + 120;
                while (performance.now() < until);
                await frame();
            }
        });
        if (leave === "closes") await page.goto(`${origin}/shallot/none`);
        else {
            await page.evaluate(() => {
                for (const [name, value] of [
                    ["hidden", true],
                    ["visibilityState", "hidden"],
                ] as const)
                    Object.defineProperty(document, name, { configurable: true, value });
                document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
            });
        }
        const events = () =>
            intake
                .join("\n")
                .split("\n")
                .filter(Boolean)
                .map((line) => JSON.parse(line) as RumEvent);
        const last = () =>
            events()
                .filter(({ type }) => type === "view")
                .sort((a, b) => a._dd.document_version! - b._dd.document_version!)
                .at(-1)?.context;
        // The SDK batches: the summary left 3 to 18 s after hiding in six visits, and has a 30 s ceiling.
        await expect
            .poll(() => last()?.slow_frames ?? 0, { timeout: 40_000 })
            .toBeGreaterThanOrEqual(3);
        const { frames, slow_frames, slow_frame_percent, worst_frame_ms } = last()!;
        expect(frames).toBeGreaterThanOrEqual(slow_frames!);
        expect(slow_frame_percent).toBeGreaterThan(0);
        expect(worst_frame_ms).toBeGreaterThanOrEqual(100);
        expect(events().filter(({ vital }) => vital?.name === "slow_frame")).toEqual([]);
    });
