import { expect } from "playwright/test";
import { HOSTED_CUBES } from "../src/hosted-cubes";
import { hostedOrigin, test } from "./site-fixture";

const path = "/shallot/multiplayer/";

test("hosted cubes plays solo when the server is unreachable", async ({ page }) => {
    const attempted = page.waitForRequest(`${hostedOrigin}/rooms`);
    await page.goto(path);
    await attempted;
    await expect(page.locator("#seats")).toHaveText("solo", { timeout: 15_000 });
    await expect(page.locator("canvas")).toBeVisible();
    await expect(page.locator("[data-shallot-bootstrap]")).toHaveCount(0);
});

test("copying a room link keeps the deployed subpath and room code", async ({ context, page }) => {
    const code = "0123456789";
    const socketRequests: URL[] = [];
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.route(`${hostedOrigin}/rooms`, (route) => route.fulfill({ json: [] }));
    await page.routeWebSocket(`${HOSTED_CUBES.server}/**`, (socket) => {
        socketRequests.push(new URL(socket.url()));
        // Announce a room without opening an upstream socket or running a simulation server.
        socket.send(`room:${code}`);
    });
    await page.goto(path);
    await expect(page.locator("[data-shallot-bootstrap]")).toHaveCount(0);
    await page.locator("#panel summary").click();
    await expect(page.locator("#room-code")).toHaveText(code);
    await page.getByRole("button", { name: "Copy link" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    expect(link.origin).toBe(new URL(page.url()).origin);
    expect(`${link.pathname}${link.search}`).toBe(`${path}?room=${code}`);

    socketRequests.length = 0;
    await page.goto(link.href);
    await expect
        .poll(() =>
            socketRequests.map((url) => [
                url.searchParams.get("intent"),
                url.searchParams.get("code"),
            ]),
        )
        .toContainEqual(["join", code]);
});
