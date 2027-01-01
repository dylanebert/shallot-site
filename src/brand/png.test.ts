import { expect, test } from "bun:test";
import { inflateSync } from "node:zlib";
import { DARK } from "./mark";
import { toPng } from "./png";

test("a grid becomes an RGBA PNG: each cell a square of its color, an empty cell clear or the ground", () => {
    const [gold, ink, clear, ground] = [
        [0xd4, 0x95, 0x60, 255],
        [0xf0, 0xe6, 0xd6, 255],
        [0, 0, 0, 0],
        [1, 2, 3, 255],
    ];
    for (const [empty, png] of [
        [clear, toPng([["gold", null, "ink"]], DARK, 2)],
        [ground, toPng([["gold", null, "ink"]], DARK, 2, "#010203")],
    ] as const) {
        expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
        const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
        const chunks = new Map<string, Uint8Array>();
        for (let at = 8; at < png.length; ) {
            const length = view.getUint32(at);
            const body = png.subarray(at + 4, at + 8 + length);
            expect(view.getUint32(at + 8 + length)).toBe(Bun.hash.crc32(body));
            chunks.set(new TextDecoder().decode(body.subarray(0, 4)), body.subarray(4));
            at += 12 + length;
        }
        expect([...chunks.keys()]).toEqual(["IHDR", "IDAT", "IEND"]);
        expect([...chunks.get("IHDR")!]).toEqual([0, 0, 0, 6, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
        const row = [0, ...[gold, gold, empty, empty, ink, ink].flat()];
        expect([...inflateSync(chunks.get("IDAT")!)]).toEqual([...row, ...row] as number[]);
    }
});
