import { existsSync, readdirSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** The site repo root. */
export const root = fileURLToPath(new URL("../", import.meta.url));

/** Every file of this repository that the build reads or runs. */
export const SITE_BUILD_INPUTS = [
    "package.json",
    "bun.lock",
    "scripts/build-site.ts",
    "scripts/build-pages.ts",
    "src/home.ts",
    "src/roster.ts",
    "src/hosted-cubes.ts",
    "src/isolation.ts",
    "src/brand/client.ts",
    "src/brand/mark.ts",
    "src/brand/page.ts",
    "src/brand/theme.ts",
    "src/brand/png.ts",
    "src/rum-build.ts",
    "src/site.ts",
    "src/rum-config.ts",
    "src/rum-runtime.ts",
    "src/rum-sampler.ts",
    "src/rum-compile-vitals.ts",
    "src/site-stamp.ts",
];

/** The package directory Bun installed for the site's Shallot dependency. */
export const shallotPackage = resolve(root, "node_modules/@dylanebert/shallot");

if (!existsSync(resolve(shallotPackage, "package.json"))) {
    throw new Error("@dylanebert/shallot is not installed; run `bun install`");
}

const manifest = JSON.parse(readFileSync(resolve(shallotPackage, "package.json"), "utf8")) as {
    version?: unknown;
};

if (typeof manifest.version !== "string") {
    throw new Error("the installed @dylanebert/shallot package has no version");
}

/** Version of the package this site actually resolves; labels and source links use this identity. */
export const shallotVersion = manifest.version;

/** Content identity for the exact installed Shallot tree, including same-version live edits. */
export interface ShallotIdentity {
    version: string;
    contentHash: string;
}

/** Examples shipped in that exact installed package. */
export const shallotExamples = resolve(shallotPackage, "examples");

/** Hash installed package files, not its version alone: live edits may retain the same version. */
export function installedShallotIdentity(packageRoot = shallotPackage): ShallotIdentity {
    const hash = new Bun.CryptoHasher("sha256");
    const files: string[] = [];
    const walk = (directory: string) => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            if ([".git", "node_modules", "target"].includes(entry.name)) continue;
            const path = resolve(directory, entry.name);
            if (entry.isDirectory()) walk(path);
            else if (entry.isFile()) files.push(path);
        }
    };
    walk(packageRoot);
    for (const path of files.sort()) {
        const rel = relative(packageRoot, path).split(sep).join("/");
        hash.update(`\0${rel}\0`);
        hash.update(readFileSync(path));
    }
    return { version: shallotVersion, contentHash: hash.digest("hex") };
}
