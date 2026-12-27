import { test as base } from "playwright/test";
import { HOSTED_CUBES } from "../src/hosted-cubes";

export const hostedOrigin = `https://${new URL(HOSTED_CUBES.server).host}`;

export const test = base.extend<{ blockHosted: undefined }>({
    serviceWorkers: "block",
    blockHosted: [
        async ({ context }, use) => {
            await context.route(`${hostedOrigin}/**`, (route) => route.abort());
            await context.routeWebSocket("**/*", (socket) => socket.close());
            await use();
        },
        { auto: true },
    ],
});
