// Physics steps on several threads only in a cross-origin-isolated page, and GitHub Pages cannot send
// the headers. A service worker beside the page adds them to its document. Physics starts its threads
// from blob URLs, which inherit the document's policy, so nothing else is intercepted.

/** The examples served isolated. Resources and iframes from other origins must opt in to load there. */
export const ISOLATED: readonly string[] = ["physics"];

export const ISOLATION_WORKER_FILE = "isolation-worker.js";

export const ISOLATION_WORKER = `addEventListener("fetch", (event) => {
    if (event.request.mode !== "navigate") return;
    event.respondWith(
        fetch(event.request).then((response) => {
            if (response.type === "opaqueredirect") return response;
            const headers = new Headers(response.headers);
            headers.set("Cross-Origin-Opener-Policy", "same-origin");
            headers.set("Cross-Origin-Embedder-Policy", "require-corp");
            return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
        }),
    );
});
`;

/**
 * Registers the worker and reloads through it. A visit's first load precedes the worker and a hard reload
 * skips it, so both reload. A page still not isolated within 10 s of that reload stays on one thread
 * instead of looping, as under DevTools' "Bypass for network". The mark is a time, never cleared: Chromium
 * keeps isolated pages in another process, and a removal made there does not reach the next page outside it.
 */
export const ISOLATION_SNIPPET = `<script>
(function () {
    if (window.crossOriginIsolated || !navigator.serviceWorker) return;
    var mark = "shallot:isolation-reload";
    if (Date.now() - sessionStorage.getItem(mark) < 10000) return;
    navigator.serviceWorker.register("./${ISOLATION_WORKER_FILE}").then(function () {
        return navigator.serviceWorker.ready;
    }).then(function () {
        sessionStorage.setItem(mark, Date.now());
        location.reload();
    }).catch(function (error) {
        console.warn("physics stays on one thread:", error);
    });
})();
</script>
`;
