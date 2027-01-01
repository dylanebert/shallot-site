import { expect, test } from "bun:test";
import { compileVitalReports } from "./rum-compile-vitals";

const PREFIX = "shallot:pipeline-compile:";

test("each measure under the prefix becomes a vital at its epoch time; no other does", () => {
    const entries = [
        { name: `${PREFIX}sear-forward`, startTime: 500, duration: 73.5 },
        { name: "some-other-measure", startTime: 200, duration: 10 },
        { name: `noise-${PREFIX}x`, startTime: 0, duration: 1 },
        { name: `${PREFIX}b`, startTime: 10, duration: 2 },
    ];
    expect(compileVitalReports(entries, PREFIX, 1_000_000)).toEqual([
        {
            name: `${PREFIX}sear-forward`,
            startTime: 1_000_500,
            duration: 73.5,
            context: { label: "sear-forward" },
        },
        { name: `${PREFIX}b`, startTime: 1_000_010, duration: 2, context: { label: "b" } },
    ]);
});
