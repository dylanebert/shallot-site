import { existsSync, readdirSync } from "node:fs";
import { HOSTED_CUBES } from "./hosted-cubes";
import { shallotExamples } from "./site";

export interface DemoEntry {
    slug: string;
    hosted?: typeof HOSTED_CUBES;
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
    .map((slug) => (slug === HOSTED_CUBES.slug ? { slug, hosted: HOSTED_CUBES } : { slug }));
