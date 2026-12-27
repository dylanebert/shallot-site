import { existsSync, readdirSync } from "node:fs";
import { HOSTED_CUBES } from "./hosted-cubes";
import { shallotExamples } from "./site";

export interface DemoEntry {
    slug: string;
    title: string;
    hosted?: typeof HOSTED_CUBES;
}

function deriveTitle(slug: string): string {
    return slug
        .split("-")
        .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
        .join(" ");
}

if (!existsSync(shallotExamples)) {
    throw new Error(`installed Shallot package has no examples directory: ${shallotExamples}`);
}

const slugs = readdirSync(shallotExamples, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

if (slugs.length === 0) {
    throw new Error(`installed Shallot package has no addable examples: ${shallotExamples}`);
}

export const ROSTER: DemoEntry[] = [...new Set([...slugs, HOSTED_CUBES.slug])]
    .sort()
    .map((slug) =>
        slug === HOSTED_CUBES.slug
            ? { slug, title: deriveTitle(slug), hosted: HOSTED_CUBES }
            : { slug, title: deriveTitle(slug) },
    );
