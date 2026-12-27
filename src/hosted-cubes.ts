export const HOSTED_CUBES = {
    slug: "multiplayer",
    repository: "https://github.com/dylanebert/shallot-cubes",
    commit: "c9f6d22153aeef4fe7fe31313034bbb0f9dafffa",
    server: "wss://shallot-cubes.fly.dev",
    // SHA-256 of the vendored package archive, not the site's installed package tree.
    shallot: {
        version: "0.11.0",
        contentHash: "ebb4877eeb4ec8bbe2151033971c6d8219e53d5dfb18d64f176eba755e7bbdaf",
    },
} as const;
