// Datadog RUM browser-app credentials — the one place a rotation edits. A RUM `clientToken` is
// public by design (it ships in every RUM customer's HTML), so committing it here is normal.
// The application lives in the Dylan Sandbox 001 org, app name shallot-site.
export const RUM_CONFIG = {
    applicationId: "a5ffefd9-8f32-49dd-b8ae-ff31988e6bfe",
    clientToken: "pube2bd4a743b9fd4d05457e14b56fa53c5",
    site: "datadoghq.com",
    service: "shallot-site",
    sessionSampleRate: 100,
    trackLongTasks: true,
    sessionReplaySampleRate: 0,
    // The v6 CDN exposes Feature Operations but does not emit their steps without this flag.
    enableExperimentalFeatures: ["feature_operation_vital"],
};

// Marker comment `scripts/build-site.ts` injects at the top of the RUM snippet and
// `scripts/check-site.ts`'s injection-presence clause matches on — cheaper and more specific
// than matching the CDN URL or a config field, and shared so the two never drift apart.
export const RUM_INJECTION_MARKER = "<!-- shallot: datadog rum slow-frame vitals -->";

// Plain, dependency-free inline JS — runs in the visitor's browser before `DD_RUM.init`, so it
// cannot import anything. Derives the Datadog `env` facet from the served hostname: "prod" for
// dylanebert.com and any subdomain (the site is served at dylanebert.com/shallot/),
// "local" otherwise (a local dev preview, or a raw
// `file://`/IP checkout) — so a localhost preview is tagged "local" and never pollutes prod's
// slow-frame vitals. One shared string: `scripts/build-site.ts` injects
// it verbatim and `scripts/check-site.ts`'s env-presence clause matches on the same literal, so
// the two never drift apart (mirrors `RUM_INJECTION_MARKER` above).
export const RUM_ENV_SNIPPET =
    "var ddEnv=/(^|\\.)dylanebert\\.com$/.test(location.hostname)?'prod':'local';";

// The staging build's env sibling — a constant `ddEnv`, no hostname derivation. Staging deploys
// to a Cloudflare `pages.dev` URL that shares no host-suffix rule with `dylanebert.com`, so
// `RUM_ENV_SNIPPET`'s regex has nothing to key on there; rather than generalize that regex (which
// would put the prod path at risk for staging's sake), `scripts/build-site.ts` selects between the
// two sibling constants by build mode. Same shared-literal discipline as `RUM_ENV_SNIPPET`:
// `build-site.ts` injects this verbatim in staging mode and `check-site.ts`'s clause-5 env
// check matches on the same literal, so the two never drift apart. `RUM_ENV_USAGE` below is
// shared unchanged — it wires whichever of the two derivations ran into `DD_RUM.init`.
export const RUM_ENV_SNIPPET_STAGING = "var ddEnv='staging';";

// The `env` wiring into `DD_RUM.init` — the derivation line above (`RUM_ENV_SNIPPET`) computes
// `ddEnv` but does nothing until it's spread into the init call. `scripts/build-site.ts` opens
// its `Object.assign(...)` call with this exact literal; `scripts/check-site.ts`'s clause 5
// matches on it separately from `RUM_ENV_SNIPPET`, so a mutation that drops the derivation line
// and one that drops the wiring (leaving `ddEnv` computed but never read) each red on their own
// clause instead of one silently covering for the other.
export const RUM_ENV_USAGE = "Object.assign({env:ddEnv},";

// Datadog RUM browser-agent CDN major, pinned — checked 2026-08-25 against the served
// `/us1/v6/datadog-rum.js` bundle: `addDurationVital(name, {startTime, duration, context})` is
// present as the one-shot form the Locked decision calls for (`startDurationVital`/
// `stopDurationVital` also exist, unused here). Bump this only after re-checking that shape.
const DATADOG_RUM_CDN_MAJOR = 6;
const DATADOG_RUM_CDN_URL = `https://www.datadoghq-browser-agent.com/us1/v${DATADOG_RUM_CDN_MAJOR}/datadog-rum.js`;

// Serialized into the inline SDK setup. Keep this function self-contained.
export function scrubRoomInvitations(event: {
    view?: Record<string, unknown>;
    resource?: Record<string, unknown>;
    action?: { target?: Record<string, unknown> };
    error?: Record<string, unknown> & { resource?: Record<string, unknown> };
    long_task?: { scripts?: Record<string, unknown>[] };
    context?: Record<string, unknown>;
}) {
    function scrub(text: string) {
        return text.replace(/(^|[?&]|&amp;)([\w%]+)=([^&#\s"'<>]*)/g, (match, prefix, key) => {
            try {
                if (/^(room|code|creator)$/i.test(decodeURIComponent(key))) {
                    return `${prefix}${key}=REDACTED`;
                }
            } catch {
                // Not a valid percent-encoded parameter name.
            }
            return match;
        });
    }
    function fields(object: Record<string, unknown> | undefined, ...keys: string[]) {
        if (!object) return;
        for (const key of keys) {
            const value = object[key];
            if (typeof value === "string") object[key] = scrub(value);
        }
    }
    function scrubContext(object: Record<string, unknown>) {
        fields(object, ...Object.keys(object));
        for (const value of Object.values(object)) {
            if (value && typeof value === "object") scrubContext(value as Record<string, unknown>);
        }
    }
    fields(event.view, "url", "referrer", "name");
    const performance = event.view?.performance as { lcp?: Record<string, unknown> } | undefined;
    fields(performance?.lcp, "resource_url");
    fields(event.resource, "url");
    fields(event.error?.resource, "url");
    fields(event.error, "message", "stack", "handling_stack");
    fields(event.action?.target, "name");
    for (const script of event.long_task?.scripts ?? []) fields(script, "source_url", "invoker");
    if (event.context) scrubContext(event.context);
}

// `crossOrigin='anonymous'` on the injected script element: the browser capture gate's file preview sends
// `Cross-Origin-Embedder-Policy: require-corp` (`src/project/vite.ts`, unconditional on
// every serve surface — for the multithreaded WASM kernel, unrelated to RUM) and the CDN never sends a
// `Cross-Origin-Resource-Policy` header, so a plain no-cors `<script src>` load is blocked
// (`net::ERR_BLOCKED_BY_RESPONSE.NotSameOriginAfterDefaultedToSameOriginByCoep`, reproduced 2026-08-25 —
// every `bun scripts/demos.ts` entry point failed on it). The CDN does answer a CORS request with
// `Access-Control-Allow-Origin: *` (verified against a request carrying an `Origin` header), and a
// CORS-mode load is exempt from the CORP check entirely — so `crossOrigin` fixes the file-preview failure
// without needing a header change in the installed Shallot package or the deployed site, which never
// sets COEP (a static host can't set headers, the doc comment above `CROSS_ORIGIN_ISOLATION` already notes).
export function datadogInitSnippet(
    mode: "prod" | "staging" = "prod",
    buildId = "development",
): string {
    const envSnippet = mode === "staging" ? RUM_ENV_SNIPPET_STAGING : RUM_ENV_SNIPPET;
    const config = { ...RUM_CONFIG, version: buildId };
    return `${RUM_INJECTION_MARKER}
<script>
var ddAllowed=${mode === "prod" ? "/(^|\\.)dylanebert\\.com$/.test(location.hostname)" : "location.hostname==='shallot-staging.pages.dev'&&/^[a-zA-Z0-9_-]{1,64}$/.test(new URLSearchParams(location.search).get('rum_run')||'')&&['clean','error'].includes(new URLSearchParams(location.search).get('rum_case')||'')&&new URLSearchParams(location.search).getAll('rum_run').length===1&&new URLSearchParams(location.search).getAll('rum_case').length===1"};
if(ddAllowed){
// Register before the SDK: its own beforeunload listener flushes the final batch.
window.addEventListener('beforeunload',function(){window.dispatchEvent(new Event('shallot:page-ending'))});
(function(h,o,u,n,d) {
    h=h[d]=h[d]||{q:[],onReady:function(c){h.q.push(c)}}
    d=o.createElement(u);d.async=1;d.src=n;d.crossOrigin='anonymous'
    n=o.getElementsByTagName(u)[0];n.parentNode.insertBefore(d,n)
})(window,document,'script','${DATADOG_RUM_CDN_URL}','DD_RUM')
window.DD_RUM.onReady(function() {
    ${envSnippet}
    window.DD_RUM.init(${RUM_ENV_USAGE}${JSON.stringify(config)},{beforeSend:${scrubRoomInvitations.toString()}}));
});
}
</script>
`;
}
