export const HOSTED_CUBES = {
    slug: "multiplayer",
    repository: "https://github.com/dylanebert/shallot-cubes",
    commit: "c12bcf73d4dbb3c66c540dd677c403c9f518daa3",
    server: "wss://shallot-cubes.fly.dev",
    // SHA-256 of the vendored package archive, not the site's installed package tree.
    shallot: {
        version: "0.11.0",
        contentHash: "ebb4877eeb4ec8bbe2151033971c6d8219e53d5dfb18d64f176eba755e7bbdaf",
    },
} as const;
