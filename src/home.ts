import { lockup, toSvg } from "./brand/mark";
import {
    AGENTS_LINK,
    CHECK,
    CODE,
    COPY,
    CSS_PALETTE,
    FONTS,
    STYLE,
    THEME_SCRIPT,
    TOGGLE,
    top,
} from "./brand/theme";
import type { DemoEntry } from "./roster";

// The site home at /shallot/: the lockup splashing in, the one-line promise, quick start, the
// examples, and the foot: a row of small links (brand, llms.txt, github, npm, changelog), then the
// copyright, license, and build label. The top row is only the GitHub and npm icons; brand is a
// detail that doesn't earn a place there. The examples themselves are built
// separately; `clientScript` is the bundled `site/brand/client.ts`, `rum` the Datadog init
// snippet (page views only, no frame sampler).

export function siteIndex(
    demos: DemoEntry[],
    version: string,
    mode: "prod" | "staging",
    clientScript: string = "",
    rum: string = "",
): string {
    // The installed package version is the site's Shallot identity in both production and staging.
    const at = `v${version}`;
    const codeUrl = (slug: string) =>
        `https://github.com/dylanebert/shallot/tree/${at}/examples/${slug}`;
    const rows = demos
        .map(({ slug, hosted }) => {
            const command = `bun create shallot ${slug} --template ${slug}`;
            const copy = hosted
                ? ""
                : `<button class="icon" type="button" aria-label="Copy the command to create ${slug}" title="${command}" data-copy="${command}">${COPY}${CHECK}</button>`;
            const source = hosted ? `${hosted.repository}/tree/${hosted.commit}` : codeUrl(slug);
            return `<li><a class="play" href="./${slug}/">${slug}</a>${copy}<a class="icon" href="${source}" target="_blank" rel="noopener" aria-label="${slug} source">${CODE}</a></li>`;
        })
        .join("\n");
    const out = (href: string, text: string) =>
        `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
    const release = out(`https://github.com/dylanebert/shallot/releases/tag/${at}`, at);
    const label = mode === "staging" ? `staging · ${release}` : release;
    const links = [
        `<a href="./brand/">brand</a>`,
        `<a href="./llms.txt">llms.txt</a>`,
        out("https://github.com/dylanebert/shallot", "github"),
        out("https://www.npmjs.com/package/@dylanebert/shallot", "npm"),
        out(`https://github.com/dylanebert/shallot/blob/${at}/CHANGELOG.md`, "changelog"),
    ].join(" · ");
    const legal = `© ${new Date().getUTCFullYear()} Dylan Ebert · ${out(`https://github.com/dylanebert/shallot/blob/${at}/LICENSE`, "MIT")} · ${label}`;
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>shallot</title>
<meta name="description" content="webgpu game engine. fast by default, instant iteration, runs where webgpu does.">
<link rel="icon" href="./brand/mark-32.png">
${AGENTS_LINK("home")}
${FONTS}
${THEME_SCRIPT}
<style>${STYLE}
header { display: grid; gap: 18px; padding: 24px 0 8px; }
header p { font-size: 17px; text-wrap: balance; }
.demos { list-style: none; }
.demos li { display: flex; align-items: center; border-bottom: 1px solid var(--line); font-family: "JetBrains Mono", monospace; font-size: 13px; }
.demos li:last-child { border-bottom: none; }
.demos .play { flex: 1; padding: 10px 0; }
.demos .icon { display: inline-flex; padding: 10px 0 10px 16px; color: var(--muted); background: none; border: 0; cursor: pointer; }
.demos .icon:hover, .demos .icon:focus-visible { color: var(--gold); }
.demos .icon svg { width: 14px; height: 14px; stroke: currentColor; fill: none; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.demos .icon svg + svg, .demos .icon[data-copied] svg:first-child { display: none; }
.demos .icon[data-copied] svg + svg { display: block; }
.needs { font-size: 13px; }
.warn { color: var(--gold); font-size: 14px; }
.warn a { text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--gold) 45%, transparent); text-underline-offset: 3px; }
.steps { display: grid; gap: 8px; }
.steps .c { color: var(--muted); }
.steps a { color: inherit; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 3px; }
[hidden] { display: none !important; }
</style>
</head>
<body>
${TOGGLE}
<main>
${top("home")}
<header>
<div data-splash-svg data-scale="5">${toSvg(lockup(), CSS_PALETTE, 5)}</div>
<p>webgpu game engine. fast by default, instant iteration, runs where webgpu does.</p>
</header>

<section>
<h2>quick start</h2>
<div class="steps">
<pre class="block"><span class="c"># install bun</span>
curl -fsSL https://<a href="https://bun.sh" target="_blank" rel="noopener">bun.sh</a>/install | bash</pre>
<pre class="block"><span class="c"># new project</span>
bun create shallot my-game
cd my-game
bun install</pre>
<pre class="block"><span class="c"># list commands</span>
bunx shallot --help</pre>
<pre class="block"><span class="c"># run the game</span>
bun run dev</pre>
</div>
<p>open the url in a <a href="https://caniuse.com/webgpu" target="_blank" rel="noopener">supported browser</a>.</p>
</section>

<section>
<h2>examples</h2>
<div class="steps">
<pre class="block"><span class="c"># copy one</span>
bun create shallot &lt;name&gt; --template &lt;name&gt;</pre>
</div>
<p class="warn" data-webgpu-note hidden><a href="https://caniuse.com/webgpu" target="_blank" rel="noopener">WebGPU not supported.</a> examples will not run.</p>
<ul class="demos">
${rows}
</ul>
</section>

<footer><p>${links}</p><p>${legal}</p></footer>
</main>
<script type="module">${clientScript}</script>
${rum}</body>
</html>
`;
}

/**
 * `/llms.txt`, the plain-text entry for agents: what shallot is and the raw files to read, pinned to
 * the installed package version. Nothing here is rendered; the docs live in the repo.
 */
export function llmsTxt(version: string): string {
    const at = `v${version}`;
    const raw = (path: string) =>
        `https://raw.githubusercontent.com/dylanebert/shallot/${at}/${path}`;
    return `# shallot

> webgpu game engine. fast by default, instant iteration, runs where webgpu does.

Start with the README; \`bun create shallot --help\` lists examples for the problem you have.

## Read

- [README](${raw("README.md")}): quick start and examples.
- [Examples](https://github.com/dylanebert/shallot/tree/${at}/examples): \`bun create shallot --help\` lists them.

## Start

\`\`\`
# install bun
curl -fsSL https://bun.sh/install | bash

# new project
bun create shallot my-game
cd my-game
bun install

# list commands
bunx shallot --help

# run the game
bun run dev
\`\`\`

open the url in a [supported browser](https://caniuse.com/webgpu).

get started by exploring examples. start from one:

\`\`\`
# list them
bun create shallot --help

# copy one
bun create shallot <name> --template <name>
cd <name>
bun install
bun run dev
\`\`\`

The site's \`bunx playwright test\` checks that the existing built artifact starts headlessly under \`/shallot/\`. Run \`bun scripts/build-site.ts\` first; missing or stale output fails. Rendering and device evidence belong to Shallot's example checks and RUM.

## Links

- Source: https://github.com/dylanebert/shallot
- Package: https://www.npmjs.com/package/@dylanebert/shallot
- Examples: https://dylanebert.com/shallot/
- Brand: https://dylanebert.com/shallot/brand/
`;
}
