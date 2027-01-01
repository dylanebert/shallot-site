import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build as viteBuild } from "vite";

const outDir = mkdtempSync(join(tmpdir(), "rum-runtime-"));
const PREFIX = "shallot:pipeline-compile:";
const bundles = {} as Record<"prod" | "staging", string>;
beforeAll(async () => {
    for (const mode of ["prod", "staging"] as const) {
        await viteBuild({
            configFile: false,
            root: resolve(import.meta.dir, ".."),
            logLevel: "silent",
            define: {
                __PIPELINE_COMPILE_MEASURE_PREFIX__: JSON.stringify(PREFIX),
                __SHALLOT_RUM_MODE__: JSON.stringify(mode),
                __SHALLOT_DEMO_SLUG__: JSON.stringify("first-person"),
                __SHALLOT_BUILD_ID__: JSON.stringify("build-1"),
            },
            build: {
                outDir: join(outDir, mode),
                rollupOptions: {
                    input: resolve(import.meta.dir, "rum-runtime.ts"),
                    output: { entryFileNames: "runtime.js" },
                },
            },
        });
        bundles[mode] = readFileSync(join(outDir, mode, "runtime.js"), "utf8");
    }
});
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

type Measure = { name: string; startTime: number; duration: number };

/** A page that runs the built script: its frames, its visibility and its timeline are the test's. */
function visit(mode: "prod" | "staging", { search = "", sdk = true, observes = true } = {}) {
    const sent: unknown[][] = [];
    const cleared: string[] = [];
    let view: Record<string, unknown> = { kept: true };
    let next: ((time: number) => void) | undefined;
    let measured: ((list: { getEntries(): Measure[] }) => void) | undefined;
    const events: Record<string, () => void> = {};
    const document = {
        hidden: false,
        addEventListener: (type: string, run: () => void) => (events[type] = run),
    };
    const DD_RUM = {
        onReady: (run: () => void) => run(),
        addAction: (...args: unknown[]) => sent.push(["action", ...args]),
        addError: ({ message }: Error, context: unknown) => sent.push(["error", message, context]),
        addDurationVital: (...args: unknown[]) => sent.push(["vital", ...args]),
        getViewContext: () => view,
        setViewContext: (context: Record<string, unknown>) => (view = context),
    };
    const scope = {
        window: {
            ...(sdk ? { DD_RUM } : {}),
            addEventListener: (type: string, run: () => void) => (events[type] = run),
        },
        document,
        performance: { timeOrigin: 1000, clearMeasures: (name: string) => cleared.push(name) },
        requestAnimationFrame: (run: (time: number) => void) => (next = run),
        PerformanceObserver: observes
            ? class {
                  constructor(run: typeof measured) {
                      measured = run;
                  }
                  observe(options: unknown) {
                      expect(options).toEqual({ type: "measure", buffered: true });
                  }
              }
            : undefined,
        location: { search },
    };
    new Function(...Object.keys(scope), bundles[mode])(...Object.values(scope));
    return {
        sent,
        cleared,
        view: () => view,
        frame(...times: number[]) {
            for (const time of times) next!(time);
        },
        measure: (...entries: Measure[]) => measured!({ getEntries: () => entries }),
        end: () => events["shallot:page-ending"]!(),
        hide(hidden: boolean) {
            document.hidden = hidden;
            events.visibilitychange!();
        },
    };
}

test("without the SDK or an observer the page's frames go on", () => {
    const page = visit("staging", { search: "?rum_run=x&rum_case=error", sdk: false });
    page.measure({ name: `${PREFIX}x`, startTime: 0, duration: 1 });
    page.frame(0, 16, 11_000, 11_016);
    page.hide(true);
    page.end();
    const old = visit("prod", { observes: false });
    old.frame(0, 16);
    old.end();
    expect(old.view()).toMatchObject({ frames: 1 });
});

test("only a staging visit with one valid mark reports one", () => {
    const report = (mode: "prod" | "staging", search: string) => visit(mode, { search }).sent;
    const context = (rum_case: string) => ({
        synthetic: rum_case === "error",
        demo: "first-person",
        rum_run: "run-42",
        rum_case,
        application_build: "build-1",
    });
    expect(report("staging", "?rum_run=run-42&rum_case=error")).toEqual([
        ["error", "Shallot synthetic RUM source-map fixture", context("error")],
    ]);
    expect(report("staging", "?rum_run=run-42&rum_case=clean")).toEqual([
        ["action", "shallot_staging_observation", context("clean")],
    ]);
    for (const search of [
        "",
        "?rum_run=run-42",
        "?rum_run=bad!&rum_case=error",
        "?rum_run=run-42&rum_case=other",
        "?rum_run=a&rum_run=b&rum_case=error",
        "?rum_run=a&rum_case=error&rum_case=clean",
    ])
        expect(report("staging", search), search).toEqual([]);
    expect(report("prod", "?rum_run=run-42&rum_case=error")).toEqual([]);
    expect(bundles.prod).not.toContain("Shallot synthetic RUM source-map fixture");
});

test("each compile is reported once and only it is cleared from the page's timeline", () => {
    const page = visit("prod");
    page.measure(
        { name: `${PREFIX}sky`, startTime: 5, duration: 7 },
        { name: "the game's own", startTime: 0, duration: 1 },
    );
    expect(page.sent).toEqual([
        ["vital", "pipeline_compile", { startTime: 1005, duration: 7, context: { label: "sky" } }],
    ]);
    expect(page.cleared).toEqual([`${PREFIX}sky`]);
});

test("the view's summary counts shown frames alone, and comes every 10 s, on hiding and at the end", () => {
    const page = visit("prod");
    const summary = (frames: number, slow: number, worst: number) => ({
        kept: true,
        frames,
        slow_frames: slow,
        slow_frame_percent: Math.round((1000 * slow) / frames) / 10,
        worst_frame_ms: worst,
    });
    page.end();
    expect(page.view()).toEqual({ kept: true });
    page.frame(100, 116, 196);
    expect(page.view()).toEqual({ kept: true });
    page.hide(true);
    expect(page.view()).toEqual(summary(2, 1, 80));
    // No frame while hidden: the first after it ends a gap, not a slow frame.
    page.hide(false);
    page.frame(5196, 5212);
    // A browser that draws while hidden, at its own pace.
    page.hide(true);
    page.frame(6212, 7212);
    page.hide(false);
    page.frame(8212, 8228);
    page.end();
    expect(page.view()).toEqual(summary(4, 1, 80));
    page.frame(8244);
    expect(page.view()).toEqual(summary(4, 1, 80));
    page.frame(10_000);
    expect(page.view()).toEqual(summary(6, 2, 1756));
});
