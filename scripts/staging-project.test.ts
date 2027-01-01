import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "staging-project-"));
const project = {
    name: "shallot-staging",
    subdomain: "shallot-staging.pages.dev",
    production_branch: "main",
    domains: ["shallot-staging.pages.dev"],
};

/** Runs the script over a Cloudflare that holds `projects`, creates `created` and answers `status`. */
async function setup(name: string, projects: object[], created: object = project, status = 200) {
    const [preload, calls, output] = ["ts", "calls", "output"].map((end) =>
        join(dir, `${name}.${end}`),
    );
    writeFileSync(calls!, "");
    writeFileSync(
        preload!,
        `import { appendFileSync } from "node:fs";
        globalThis.fetch = async (url, { method = "GET", body } = {}) => {
            appendFileSync(${JSON.stringify(calls)}, [method, new URL(url).pathname, body].filter(Boolean).join(" ") + "\\n");
            const result = method === "POST" ? ${JSON.stringify(created)} : ${JSON.stringify(projects)};
            return Response.json({ success: ${status === 200}, result }, { status: ${status} });
        };`,
    );
    const script = join(import.meta.dir, "staging-project.ts");
    const child = Bun.spawn([process.execPath, "--preload", preload!, script], {
        env: {
            ...process.env,
            CLOUDFLARE_ACCOUNT_ID: "account",
            CLOUDFLARE_API_TOKEN: "dummy-not-a-secret",
            GITHUB_OUTPUT: output,
        },
        stdout: "ignore",
        stderr: "pipe",
    });
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    return {
        code,
        stderr,
        calls: readFileSync(calls!, "utf8").trim().split("\n"),
        output: code ? "" : readFileSync(output!, "utf8"),
    };
}

test("staging uses its own Direct Upload project, makes it once, and refuses any other settings", async () => {
    const path = "/client/v4/accounts/account/pages/projects";
    try {
        const other = { ...project, name: "someone-elses" };
        const [found, made, ...refused] = await Promise.all([
            setup("found", [other, project]),
            setup("made", [other]),
            setup("host", [{ ...project, subdomain: "shallot-staging-1.pages.dev" }]),
            setup("branch", [{ ...project, production_branch: "release" }]),
            setup("git", [{ ...project, source: { type: "github" } }]),
            setup("domain", [{ ...project, domains: [...project.domains, "dylanebert.com"] }]),
            setup("name", [], other),
            setup("denied", [project], project, 403),
        ]);
        expect(found).toMatchObject({ code: 0, output: "hostname=shallot-staging.pages.dev\n" });
        expect(found!.calls).toEqual([`GET ${path}`]);
        expect(made).toMatchObject({ code: 0, output: "hostname=shallot-staging.pages.dev\n" });
        expect(made!.calls).toEqual([
            `GET ${path}`,
            `POST ${path} {"name":"shallot-staging","production_branch":"main"}`,
        ]);
        for (const [i, message] of [
            "expected hostname shallot-staging.pages.dev, got shallot-staging-1.pages.dev",
            "expected production branch main, got release",
            "Git-integrated (github)",
            "custom domains are configured (dylanebert.com)",
            "a different Pages project",
            "Cloudflare Pages API failed (403)",
        ].entries()) {
            expect(refused[i]!.stderr).toContain(message);
            expect(refused[i]!.code).toBe(1);
        }
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}, 20_000);
