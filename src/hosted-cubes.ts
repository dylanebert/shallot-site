export const HOSTED_CUBES = {
    slug: "multiplayer",
    repository: "https://github.com/dylanebert/shallot-cubes",
    commit: "80def20c835c4866ca96798abf67b154c0a45e08",
    server: "wss://shallot-cubes.fly.dev",
    // SHA-256 of the vendored package archive, not the site's installed package tree.
    shallot: {
        version: "0.11.0",
        contentHash: "b25ec5c2706552f933d04d410c207f309ea8f63ca23f23d3cb9ee56dc1c09258",
    },
} as const;
