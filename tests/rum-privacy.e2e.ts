import { expect, test } from "playwright/test";
import { datadogInitSnippet } from "../src/rum-config";

test.use({ serviceWorkers: "block" });

test("the browser SDK emits operations and scrubs invitation values before intake", async ({
    context,
    page,
    request,
}) => {
    const origin = "https://dylanebert.com";
    const sdkUrl = "https://www.datadoghq-browser-agent.com/us1/v6/datadog-rum.js";
    const sdk = await request.get(sdkUrl);
    expect(sdk.ok()).toBe(true);
    const sdkBody = await sdk.body();
    const secrets = ["PrivateRoom123", "ResourceCode123", "CreatorKey123", "ReferrerCode123"];
    const [room, code, creator, referrer] = secrets;
    const resource = `/rooms?code=${code}&creator=${creator}&keep=yes`;
    const intake: string[] = [];
    await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === "/api/v2/rum") {
            intake.push(route.request().postData() ?? "");
            return route.fulfill({ status: 202, headers: { "access-control-allow-origin": "*" } });
        }
        if (url.href === sdkUrl) {
            return route.fulfill({ contentType: "text/javascript", body: sdkBody });
        }
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/rooms") return route.fulfill({ status: 418, body: "refused" });
        if (url.pathname !== "/play") return route.fulfill({ body: "next page" });
        return route.fulfill({
            contentType: "text/html",
            body: `${datadogInitSnippet()}
                <span data-dd-action-name="Room code" style="display:inline-block;padding:8px"><output aria-label="Room code">${room}</output></span>
                <script>
                DD_RUM.onReady(async () => {
                    await fetch(${JSON.stringify(resource)});
                    DD_RUM.addError(new Error('Room request failed at ' + location.origin + ${JSON.stringify(resource)}));
                    DD_RUM.addAction('request?creator=' + ${JSON.stringify(creator)});
                    const start = (operationKey) => DD_RUM.startFeatureOperation('join_room', {operationKey});
                    start('successful-test-attempt');
                    DD_RUM.succeedFeatureOperation('join_room', {
                        operationKey: 'successful-test-attempt', context: {how: 'quick', people: 2},
                    });
                    start('abandoned-test-attempt');
                    window.addEventListener('shallot:page-ending', () => {
                        DD_RUM.onReady(() => {
                            DD_RUM.failFeatureOperation('join_room', 'abandoned', {
                                operationKey: 'abandoned-test-attempt', context: {why: 'page closed'},
                            });
                            DD_RUM.addAction('room_ended', {why: 'page closed'});
                        });
                    });
                    document.body.dataset.ready = 'yes';
                });
                </script>`,
        });
    });
    await page.goto(`${origin}/play?room=${room}&keep=yes`, {
        referer: `${origin}/from?code=${referrer}`,
    });
    await expect(page.locator("body")).toHaveAttribute("data-ready", "yes");
    await page.locator("span").click({ position: { x: 1, y: 1 } });
    await page.goto(`${origin}/next`);
    await expect.poll(() => intake.join("\n")).toContain('"name":"room_ended"');
    const wire = intake.join("\n");
    for (const secret of secrets) expect(wire).not.toContain(secret);
    const events = wire
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    expect(events).toEqual(
        expect.arrayContaining([
            expect.objectContaining({
                type: "view",
                view: expect.objectContaining({
                    url: `${origin}/play?room=REDACTED&keep=yes`,
                    referrer: `${origin}/from?code=REDACTED`,
                }),
            }),
            expect.objectContaining({
                type: "resource",
                resource: expect.objectContaining({
                    url: `${origin}/rooms?code=REDACTED&creator=REDACTED&keep=yes`,
                }),
            }),
            expect.objectContaining({
                type: "action",
                action: expect.objectContaining({
                    type: "click",
                    target: { name: "Room code" },
                }),
            }),
            expect.objectContaining({
                type: "action",
                action: expect.objectContaining({
                    type: "custom",
                    target: { name: "room_ended" },
                }),
                context: { why: "page closed" },
            }),
            expect.objectContaining({
                type: "error",
                error: expect.objectContaining({
                    message: expect.stringContaining("code=REDACTED&creator=REDACTED"),
                    stack: expect.stringContaining("room=REDACTED"),
                }),
            }),
        ]),
    );
    expect(events).toContainEqual(
        expect.objectContaining({
            type: "action",
            action: expect.objectContaining({ target: { name: "request?creator=REDACTED" } }),
        }),
    );
    const operations = events.filter((event) => event.vital?.name === "join_room");
    expect(
        operations.map(({ vital, context }) => [
            vital.operation_key,
            vital.step_type,
            vital.failure_reason,
            context,
        ]),
    ).toEqual([
        ["successful-test-attempt", "start", undefined, undefined],
        ["successful-test-attempt", "end", undefined, { how: "quick", people: 2 }],
        ["abandoned-test-attempt", "start", undefined, undefined],
        ["abandoned-test-attempt", "end", "abandoned", { why: "page closed" }],
    ]);
    for (const event of events.filter((event) => event.view?.url?.includes("/play"))) {
        expect(event.view.url).toBe(`${origin}/play?room=REDACTED&keep=yes`);
    }
});
