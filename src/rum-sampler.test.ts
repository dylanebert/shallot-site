import { expect, test } from "bun:test";

import { countFrame, frameSummary, NO_FRAMES } from "./rum-sampler";

const count = (timestamps: number[], from = NO_FRAMES) => timestamps.reduce(countFrame, from);

test("a frame of 50 ms or more is slow; the first timestamp is no frame", () => {
    expect(frameSummary(count([1000]))).toEqual({
        frames: 0,
        slow_frames: 0,
        slow_frame_percent: 0,
        worst_frame_ms: 0,
    });
    // Frames of 16, 80, 49, 50, 16 and 16 ms.
    expect(frameSummary(count([0, 16, 96, 145, 195, 211, 227]))).toEqual({
        frames: 6,
        slow_frames: 2,
        slow_frame_percent: 33.3,
        worst_frame_ms: 80,
    });
}, 250);

test("a hidden interval is no frame, and counting goes on after it", () => {
    const hidden = { ...count([0, 16]), last: undefined };
    expect(frameSummary(count([5016, 5032], hidden))).toEqual({
        frames: 2,
        slow_frames: 0,
        slow_frame_percent: 0,
        worst_frame_ms: 16,
    });
}, 250);
