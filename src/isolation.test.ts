import { expect, test } from "bun:test";
import { ISOLATION_SNIPPET, ISOLATION_WORKER, ISOLATION_WORKER_FILE } from "./isolation";

const script = ISOLATION_SNIPPET.match(/<script>([\s\S]*)<\/script>/)![1]!;

/** One tab: each load runs the page's script at a time, until nothing is pending. */
function tab({ isolated = false, worker = true, refuses = false } = {}) {
    const store = new Map<string, string>();
    const registered: string[] = [];
    const warned: unknown[] = [];
    let reloads = 0;
    return {
        registered,
        warned,
        async load(time: number) {
            const before = reloads;
            const serviceWorker = worker && {
                ready: Promise.resolve(),
                async register(file: string) {
                    registered.push(file);
                    if (refuses) throw new Error("refused");
                },
            };
            const scope = {
                window: { crossOriginIsolated: isolated },
                navigator: { serviceWorker },
                sessionStorage: {
                    getItem: (key: string) => store.get(key) ?? null,
                    setItem: (key: string, value: unknown) => store.set(key, String(value)),
                },
                location: { reload: () => reloads++ },
                console: { warn: (...args: unknown[]) => warned.push(args) },
                Date: { now: () => time },
            };
            new Function(...Object.keys(scope), script)(...Object.values(scope));
            await Bun.sleep(0);
            return reloads - before;
        },
    };
}

test("a page that is not isolated reloads once through its worker, and again only 10 s later", async () => {
    const start = Date.UTC(2027, 0, 1);
    const page = tab();
    expect(await page.load(start)).toBe(1);
    expect(page.registered).toEqual([`./${ISOLATION_WORKER_FILE}`]);
    expect(await page.load(start + 1)).toBe(0);
    expect(await page.load(start + 9_999)).toBe(0);
    expect(await page.load(start + 10_000)).toBe(1);
});

test("an isolated page, one without workers and one whose worker is refused all stay", async () => {
    for (const options of [{ isolated: true }, { worker: false }]) {
        const page = tab(options);
        expect(await page.load(1e12)).toBe(0);
        expect(page.registered).toEqual([]);
    }
    const page = tab({ refuses: true });
    expect(await page.load(1e12)).toBe(0);
    expect(page.warned).toHaveLength(1);
});

test("the worker isolates the page's own document and touches nothing else", async () => {
    let listen!: (event: unknown) => void;
    const redirect = { type: "opaqueredirect" };
    const served = () =>
        new Response("page", { status: 404, headers: { "content-type": "text/html" } });
    const ask = async (mode: string, answer: unknown) => {
        new Function("addEventListener", "fetch", ISOLATION_WORKER)(
            (_: string, run: typeof listen) => (listen = run),
            async () => answer,
        );
        let response: Promise<Response> | undefined;
        listen({
            request: { mode },
            respondWith: (given: typeof response) => (response = given),
        });
        return response;
    };
    const page = (await ask("navigate", served()))!;
    expect([page.status, await page.text()]).toEqual([404, "page"]);
    expect(Object.fromEntries(page.headers)).toEqual({
        "content-type": "text/html",
        "cross-origin-embedder-policy": "require-corp",
        "cross-origin-opener-policy": "same-origin",
    });
    expect(await ask("navigate", redirect)).toBe(redirect as never);
    expect(await ask("no-cors", served())).toBeUndefined();
});
