// Browser-only rAF/SDK glue — drives `rum-sampler.ts`'s and `rum-compile-vitals.ts`'s pure
// decision logic with real `requestAnimationFrame` timestamps and `PerformanceObserver` entries,
// reporting through the Datadog RUM CDN snippet's global. Bundled by `scripts/build-site.ts`
// (Vite, browser target) as a separate asset; staging builds carry its source map. Its browser
// boundary is exercised with a missing-SDK runtime test; the logic it drives is tested in
// `rum-sampler.test.ts` and `rum-compile-vitals.test.ts`.

import { compileVitalReports } from "./rum-compile-vitals";
import { countFrame, frameSummary, NO_FRAMES } from "./rum-sampler";

declare global {
    interface Window {
        DD_RUM?: {
            onReady: (callback: () => void) => void;
            addDurationVital: (
                name: string,
                options: { startTime: number; duration: number; context: Record<string, unknown> },
            ) => void;
            addError?: (error: Error, context?: Record<string, unknown>) => void;
            addAction?: (name: string, context?: Record<string, unknown>) => void;
            getViewContext?: () => Record<string, unknown>;
            setViewContext?: (context: Record<string, unknown>) => void;
        };
    }
}

// Inlined at build time (`scripts/build-site.ts`'s `buildRumRuntimeBundle`, `Bun.build`'s
// `define`) — never imported. `src/engine/runtime/gpu.ts`'s
// `PIPELINE_COMPILE_MEASURE_PREFIX` can't be imported directly into this browser bundle: `gpu.ts`
// has a top-level `tgpu.fn(...)` call, a real side effect no bundler can tree-shake, so any import
// from it pulls TypeGPU's whole module graph in (measured 0.56 MB / 170 modules for a probe
// importing only the constant — `rum-compile-vitals.ts`'s own docblock records the same fact).
declare const __PIPELINE_COMPILE_MEASURE_PREFIX__: string;
declare const __SHALLOT_RUM_MODE__: "prod" | "staging";
declare const __SHALLOT_DEMO_SLUG__: string;
declare const __SHALLOT_BUILD_ID__: string;

// Qualification observations run only in the first-person staging artifact, with one valid
// run and case marker. Clean visits report a marked action; error visits report only the fixture.
if (__SHALLOT_RUM_MODE__ === "staging" && __SHALLOT_DEMO_SLUG__ === "first-person") {
    const params = new URLSearchParams(location.search);
    const run = params.get("rum_run");
    const visit = params.get("rum_case");
    const marked =
        run !== null &&
        /^[a-zA-Z0-9_-]{1,64}$/.test(run) &&
        params.getAll("rum_run").length === 1 &&
        (visit === "clean" || visit === "error") &&
        params.getAll("rum_case").length === 1;
    if (marked) {
        window.DD_RUM?.onReady(() => {
            const context = {
                synthetic: visit === "error",
                demo: __SHALLOT_DEMO_SLUG__,
                rum_run: run,
                rum_case: visit,
                application_build: __SHALLOT_BUILD_ID__,
            };
            if (visit === "clean") {
                window.DD_RUM?.addAction?.("shallot_staging_observation", context);
            } else {
                window.DD_RUM?.addError?.(
                    new Error("Shallot synthetic RUM source-map fixture"),
                    context,
                );
            }
        });
    }
}

// `PerformanceObserver({ type: "measure", buffered: true })` — `buffered: true` is load-bearing:
// a compile forced during boot (the sear/slab forcers `precompileAll` warms before the page is
// interactive) finishes and calls `performance.measure` well before this script's own
// `DD_RUM.onReady` fires, let alone before an observer constructed here would otherwise see it.
// `buffered` replays every matching entry already on the timeline at `observe()` time, so a
// compile finished during boot is still reported.
if (typeof PerformanceObserver !== "undefined") {
    try {
        new PerformanceObserver((list) => {
            const reports = compileVitalReports(
                list.getEntries(),
                __PIPELINE_COMPILE_MEASURE_PREFIX__,
                performance.timeOrigin,
            );
            for (const report of reports) {
                window.DD_RUM?.onReady(() => {
                    window.DD_RUM?.addDurationVital("pipeline_compile", {
                        startTime: report.startTime,
                        duration: report.duration,
                        context: { ...report.context },
                    });
                });
                // Bound the shared `performance` timeline: the drain (`gpu.ts`'s `reportCompile`)
                // writes one `measure` entry per forcer per `build()` call against a device, so a
                // page that rebuilds scenes (a demo switcher, a hot-reloaded editor) grows the timeline unboundedly
                // if nothing ever clears it (S1's review finding, owned here). Clear only what
                // this callback just forwarded — `clearMeasures(name)` removes every entry sharing
                // that name, never the whole timeline, so an unrelated `measure` entry (there are
                // none today, but the API is shared) is untouched.
                performance.clearMeasures(report.name);
            }
        }).observe({ type: "measure", buffered: true });
    } catch {
        // Telemetry never breaks the page — an older runtime or a locked-down embedder that
        // throws on `observe` degrades silently, same posture as the engine-side emitter's own
        // guard (`gpu.ts`'s `reportCompile`).
    }
}

/** Between summaries while a page is watched. Each one is part of a view update, not an event. */
const SUMMARY_MS = 10_000;
let counts = NO_FRAMES;
let summarized = 0;
// Most browsers draw no frame while hidden, so only the event sees it.
let wasHidden = false;
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    wasHidden = true;
    // Often a phone's last chance. The SDK sends it within 3 s, its interval between view updates.
    summarize();
});

function summarize(): void {
    if (!counts.frames) return;
    const summary = frameSummary(counts);
    window.DD_RUM?.onReady(() => {
        // In one call: the SDK sends a view update at the first change and holds later ones 3 s.
        const context = window.DD_RUM?.getViewContext?.();
        window.DD_RUM?.setViewContext?.({ ...context, ...summary });
    });
}

function tick(timestamp: number): void {
    // Browsers throttle or pause frames in a hidden tab, so its gap is not a slow frame.
    counts =
        document.hidden || wasHidden
            ? { ...counts, last: document.hidden ? undefined : timestamp }
            : countFrame(counts, timestamp);
    wasHidden = document.hidden;
    if (timestamp - summarized >= SUMMARY_MS) {
        summarized = timestamp;
        summarize();
    }
    requestAnimationFrame(tick);
}

// The page's snippet sends this before the SDK's final flush.
window.addEventListener?.("shallot:page-ending", summarize);

requestAnimationFrame(tick);
