export const HOSTED_CUBES = {
    slug: "multiplayer",
    repository: "https://github.com/dylanebert/shallot-cubes",
    commit: "0c3734a025bf8c685bfde5360775ccec1da9322e",
    server: "wss://shallot-cubes.fly.dev",
    // SHA-256 of the vendored package archive, not the site's installed package tree.
    shallot: {
        version: "0.11.2",
        contentHash: "29c53bae74a7fb7d093dafcb78cb7bef049c9b55012132185d1c74df1ecd0419",
    },
} as const;
