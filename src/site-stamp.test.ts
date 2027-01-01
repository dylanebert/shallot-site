import { expect, test } from "bun:test";
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { HOSTED_CUBES } from "./hosted-cubes";
import { applicationBuildId, SITE_BUILD_INPUTS } from "./rum-build";
import { root } from "./site";
import {
    demoFingerprints,
    mismatchedShallotDemos,
    readStamp,
    STAMP_FILE,
    staleDemos,
    writeStamp,
} from "./site-stamp";

test("same-version Shallot content hashes catch a partial rebuild", () => {
    const outDir = mkdtempSync(join(tmpdir(), "shallot-mixed-build-"));
    const slugs = ["first-person", "loading-screen", HOSTED_CUBES.slug];
    const markerA = { version: "0.10.0-next.2", contentHash: "a".repeat(64) };
    const markerB = { version: "0.10.0-next.2", contentHash: "b".repeat(64) };
    try {
        for (const slug of slugs) mkdirSync(join(outDir, slug));

        writeStamp(
            outDir,
            {
                "first-person": "source-a",
                "loading-screen": "source-a",
                [HOSTED_CUBES.slug]: "cubes",
            },
            { kind: "prod", version: markerA.version },
            "build-a",
            markerA,
        );
        // Mirrors `build --demo first-person`: the global build advances to B, but the
        // untouched loading-screen slot retains its original per-demo Shallot identity.
        writeStamp(
            outDir,
            { "first-person": "source-b" },
            { kind: "prod", version: markerB.version },
            "build-b",
            markerB,
        );

        const stamp = readStamp(outDir);
        expect(stamp).not.toBeNull();
        expect(stamp?.mode.version).toBe(markerB.version);
        expect(stamp?.shallot["first-person"]).toEqual(markerB);
        expect(stamp?.shallot["loading-screen"]).toEqual(markerA);
        expect(stamp?.shallot[HOSTED_CUBES.slug]).toEqual(HOSTED_CUBES.shallot);
        expect(mismatchedShallotDemos(stamp!, outDir, slugs, markerB)).toEqual([
            `loading-screen: built with Shallot 0.10.0-next.2 sha256:${"a".repeat(64)}, site resolves 0.10.0-next.2 sha256:${"b".repeat(64)}`,
        ]);
    } finally {
        rmSync(outDir, { recursive: true, force: true });
    }
});

test("every module the build runs, imports or bundles changes the build's identity", () => {
    const transpiler = new Bun.Transpiler({ loader: "ts" });
    const reached = new Set<string>();
    const visit = (path: string) => {
        if (reached.has(path)) return;
        reached.add(path);
        // The scan drops an import of types alone, which changes no output.
        for (const { path: to } of transpiler.scanImports(readFileSync(join(root, path), "utf8")))
            if (to.startsWith(".")) visit(relative(root, `${join(root, dirname(path), to)}.ts`));
    };
    for (const entry of ["scripts/build-site.ts", "src/rum-runtime.ts", "src/brand/client.ts"])
        visit(entry);
    expect([...reached].filter((path) => !SITE_BUILD_INPUTS.includes(path))).toEqual([]);
    expect(SITE_BUILD_INPUTS.filter((path) => !existsSync(join(root, path)))).toEqual([]);

    const copy = mkdtempSync(join(tmpdir(), "shallot-inputs-"));
    try {
        for (const path of SITE_BUILD_INPUTS) cpSync(join(root, path), join(copy, path));
        const shallot = { version: "1.0.0", contentHash: "a".repeat(64) };
        const ids = new Set([applicationBuildId(shallot, copy)]);
        for (const path of SITE_BUILD_INPUTS) {
            writeFileSync(join(copy, path), "changed");
            ids.add(applicationBuildId(shallot, copy));
        }
        expect(ids.size).toBe(SITE_BUILD_INPUTS.length + 1);
        rmSync(join(copy, SITE_BUILD_INPUTS[0]!));
        expect(() => applicationBuildId(shallot, copy)).toThrow("missing application build input");
    } finally {
        rmSync(copy, { recursive: true, force: true });
    }
});

test("a demo is stale once its own source, the builder or the stamp is not what built it", () => {
    const base = mkdtempSync(join(tmpdir(), "shallot-stale-"));
    const [examples, out, builder] = ["examples", "out", "builder"].map((dir) => join(base, dir));
    const slugs = ["first-person", "minimal", HOSTED_CUBES.slug, "unbuilt"];
    const write = (path: string, text: string) => {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
    };
    const identity = { version: "1.0.0", contentHash: "a".repeat(64) };
    const build = () =>
        writeStamp(
            out!,
            demoFingerprints(examples!, slugs.slice(0, 3), builder!),
            { kind: "prod", version: "1.0.0" },
            "build",
            identity,
        );
    const stale = () => staleDemos(examples!, out!, slugs, builder!).map(({ slug }) => slug);
    try {
        for (const slug of slugs) write(join(examples!, slug, "src/main.ts"), slug);
        for (const slug of slugs.slice(0, 3)) write(join(out!, slug, "index.html"), slug);
        expect(stale()).toEqual(slugs.slice(0, 3));
        build();
        expect(stale()).toEqual([]);
        write(join(examples!, "minimal/node_modules/x.js"), "installed");
        write(
            join(examples!, HOSTED_CUBES.slug, "src/main.ts"),
            "the template, which is not built",
        );
        expect(stale()).toEqual([]);
        write(join(examples!, "minimal/src/main.ts"), "changed");
        expect(stale()).toEqual(["minimal"]);
        build();
        write(join(builder!, "src/home.ts"), "changed");
        expect(stale()).toEqual(slugs.slice(0, 3));

        build();
        const stamp = readStamp(out!)!;
        for (const change of [
            { recipe: 1 },
            { buildId: undefined },
            { demos: null },
            { mode: { kind: "dev", version: "1.0.0" } },
            { shallot: { minimal: { ...identity, contentHash: "short" } } },
        ]) {
            write(join(out!, STAMP_FILE), JSON.stringify({ ...stamp, ...change }));
            expect(readStamp(out!)).toBeNull();
        }
        write(join(out!, STAMP_FILE), "{");
        expect(readStamp(out!)).toBeNull();
    } finally {
        rmSync(base, { recursive: true, force: true });
    }
});
