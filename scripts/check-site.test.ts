import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { HOSTED_CUBES } from "../src/hosted-cubes";
import { applicationBuildId } from "../src/rum-build";
import { datadogInitSnippet } from "../src/rum-config";
import { installedShallotIdentity, root, shallotExamples } from "../src/site";
import { demoFingerprints, writeStamp } from "../src/site-stamp";

const identity = installedShallotIdentity();
const buildId = applicationBuildId(identity);
const slugs = ["minimal", HOSTED_CUBES.slug];
const snippet = datadogInitSnippet("prod", buildId);
const page = (rum = snippet, body = "") =>
    `<html><head><title>minimal</title></head><body>${body}${rum}</body></html>`;
/** A published site as far as the check reads one: two demos, the site's own pages and a script. */
const artifact: Record<string, string> = {
    "index.html": page(),
    "brand/index.html": page(),
    "minimal/index.html": page(),
    "minimal/assets/app.js": 'import("./chunk.js")',
    "multiplayer/index.html": page(),
    "multiplayer/assets/app.js": `connect("${HOSTED_CUBES.server}")`,
};

async function check(
    change: Record<string, string>,
    stamp: { id?: string; version?: string } = {},
) {
    const out = mkdtempSync(join(tmpdir(), "check-site-"));
    try {
        for (const [path, text] of Object.entries({ ...artifact, ...change })) {
            mkdirSync(dirname(join(out, path)), { recursive: true });
            writeFileSync(join(out, path), text);
        }
        const { id = buildId, version = identity.version } = stamp;
        const built = demoFingerprints(shallotExamples, slugs, root);
        writeStamp(out, built, { kind: "prod", version }, id, identity);
        const child = Bun.spawn([process.execPath, "scripts/check-site.ts"], {
            cwd: root,
            env: {
                ...process.env,
                SITE_OUT_DIR: out,
                SITE_OUT_REQUIRED: "1",
                RUM_CONFIG_REQUIRED: "1",
            },
            stdout: "pipe",
            stderr: "pipe",
        });
        const [code, said] = await Promise.all([child.exited, new Response(child.stderr).text()]);
        return { code, said };
    } finally {
        rmSync(out, { recursive: true, force: true });
    }
}

test("the check before a publish passes a whole site and names each defect of a broken one", async () => {
    const cases: [string, Parameters<typeof check>[0], Parameters<typeof check>[1]?][] = [
        ["minimal/index.html: missing RUM injection", { "minimal/index.html": page("") }],
        [
            "brand/index.html: has the other mode's env snippet",
            { "brand/index.html": page(datadogInitSnippet("staging", buildId)) },
        ],
        [
            "minimal: RUM version differs from build stamp",
            { "minimal/index.html": page(datadogInitSnippet("prod", "older")) },
        ],
        [
            "index.html: invalid RUM init",
            { "index.html": page(snippet.replace("if(ddAllowed){", "if(ddAllowed){{")) },
        ],
        [
            "index.html: page carries the frame sampler",
            { "index.html": page(snippet, '<script src="./shallot-rum-x.js"></script>') },
        ],
        [
            "minimal/index.html: root-absolute generated path",
            { "minimal/index.html": page(snippet, '<img src="/logo.png">') },
        ],
        [
            "minimal/assets/app.js:2: root-absolute generated path",
            { "minimal/assets/app.js": '\nel.innerHTML = `<a href="/x">`' },
        ],
        [
            `multiplayer: missing configured server ${HOSTED_CUBES.server}`,
            { "multiplayer/assets/app.js": "" },
        ],
        [
            "minimal: scratch-shaped title",
            { "minimal/index.html": page().replace("<title>", "<title>shallot-site-") },
        ],
        ["index.html:1: placeholder credential", { "index.html": page(snippet, "PLACEHOLDER_ID") }],
        ["build stamp does not match the current site inputs", {}, { id: "older" }],
        ["build stamp uses Shallot 0.0.1", {}, { version: "0.0.1" }],
    ];
    const [whole, ...broken] = await Promise.all([
        check({}),
        ...cases.map(([, change, stamp]) => check(change, stamp)),
    ]);
    expect(whole).toEqual({ code: 0, said: "" });
    for (const [i, [message]] of cases.entries()) {
        expect(broken[i]!.said).toContain(message);
        expect(broken[i]!.code).toBe(1);
    }
}, 30_000);
