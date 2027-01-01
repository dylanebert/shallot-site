export const HOSTED_CUBES = {
    slug: "multiplayer",
    repository: "https://github.com/dylanebert/shallot-cubes",
    commit: "10cd728bd7ef7c7ebc56b843aaaa093f96ee4e49",
    server: "wss://shallot-cubes.fly.dev",
    // SHA-256 of the vendored package archive, not the site's installed package tree.
    shallot: {
        version: "0.11.3",
        contentHash: "59e82a2c2eb97caaa63367b52f769978a1e350cda70fed8395d682efac1918ab",
    },
} as const;
