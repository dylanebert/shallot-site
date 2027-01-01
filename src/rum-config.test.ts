import { expect, test } from "bun:test";
import { datadogInitSnippet, scrubRoomInvitations } from "./rum-config";

const link = "https://dylanebert.com/play?room=SECRET&keep=yes";
const clean = "https://dylanebert.com/play?room=REDACTED&keep=yes";

test("a room invitation is redacted wherever an event can carry an address", () => {
    const event = (url: string) => ({
        view: { url, referrer: url, name: url, performance: { lcp: { resource_url: url } } },
        resource: { url },
        action: { target: { name: url } },
        error: { message: url, stack: url, handling_stack: url, resource: { url } },
        long_task: { scripts: [{ source_url: url, invoker: url }] },
        context: { url, nested: { list: [{ url }], count: 1, none: null } },
    });
    const sent = event(link);
    scrubRoomInvitations(sent);
    expect(sent).toEqual(event(clean));
    expect(() => scrubRoomInvitations({})).not.toThrow();
});

test.each([
    ["?code=AB12", "?code=REDACTED"],
    ["/rooms?keep=1&creator=me#x", "/rooms?keep=1&creator=REDACTED#x"],
    ["a &amp;ROOM=AB12 b", "a &amp;ROOM=REDACTED b"],
    ["?%72oom=AB12", "?%72oom=REDACTED"],
    ["room=AB12", "room=REDACTED"],
    ["at ?room=AB12'>", "at ?room=REDACTED'>"],
    ["?showroom=AB12&%zz=1", "?showroom=AB12&%zz=1"],
    ["the room is AB12", "the room is AB12"],
])("%s is sent as %s", (text, sent) => {
    const event = { error: { message: text } };
    scrubRoomInvitations(event);
    expect(event.error.message).toBe(sent);
});

/** Runs the snippet as the page at `address` does; what it loads and starts, if anything. */
function load(mode: "prod" | "staging", address: string) {
    const script = datadogInitSnippet(mode, "build-1").match(/<script>([\s\S]*)<\/script>/)![1]!;
    let source: Record<string, unknown> | undefined;
    let started: Record<string, unknown> | undefined;
    const tag = { parentNode: { insertBefore: (added: typeof source) => (source = added) } };
    const window = { addEventListener() {} } as unknown as {
        DD_RUM: { q: (() => void)[]; init(config: typeof started): void };
    };
    const document = { createElement: () => ({}), getElementsByTagName: () => [tag] };
    new Function("window", "document", "location", script)(window, document, new URL(address));
    if (window.DD_RUM) {
        window.DD_RUM.init = (config) => (started = config);
        for (const ready of window.DD_RUM.q) ready();
    }
    return { source, started };
}

test("the SDK loads only where the site is served, under that environment", () => {
    for (const host of ["dylanebert.com", "www.dylanebert.com"]) {
        const { source, started } = load("prod", `https://${host}/shallot/`);
        expect(source).toMatchObject({ crossOrigin: "anonymous", async: 1 });
        expect(started).toMatchObject({ env: "prod", version: "build-1", service: "shallot-site" });
        expect(started!.beforeSend).toBeFunction();
    }
    const staged = "https://shallot-staging.pages.dev/first-person/?rum_run=a-1&rum_case=clean";
    expect(load("staging", staged).started).toMatchObject({ env: "staging" });
    for (const [mode, address] of [
        ["prod", "http://localhost:4175/shallot/"],
        ["prod", "https://notdylanebert.com/"],
        ["prod", "https://dylanebert.com.evil.example/"],
        ["staging", "https://shallot-staging.pages.dev/first-person/"],
        ["staging", staged.replace("a-1", "a!1")],
        ["staging", staged.replace("clean", "other")],
        ["staging", `${staged}&rum_run=b`],
        ["staging", staged.replace("shallot-staging", "preview.shallot-staging")],
    ] as const)
        expect(load(mode, address), address).toEqual({ source: undefined, started: undefined });
});
