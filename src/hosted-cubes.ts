export const HOSTED_CUBES = {
    slug: "multiplayer",
    repository: "https://github.com/dylanebert/shallot-cubes",
    commit: "b6f048edf7b79981536bdc9e807e002c3f66bd61",
    server: "wss://shallot-cubes.fly.dev",
    // SHA-256 of the vendored package archive, not the site's installed package tree.
    shallot: {
        version: "0.11.1",
        contentHash: "014ba80e4da49b0bed30fb740d0d9fe2b9a565ce8c2eb4f9758b83394f6ebd55",
    },
} as const;
