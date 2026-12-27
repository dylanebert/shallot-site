// Counts a view's frames without a DOM or SDK. `rum-runtime.ts` drives it with
// `requestAnimationFrame` timestamps and attaches the summary to the RUM view.

/** The web platform's long-frame boundary, in ms, the same on every display. */
export const SLOW_FRAME_THRESHOLD_MS = 50;

export interface FrameCounts {
    /** Undefined before the first frame and after a hidden interval, whose gap is not a frame. */
    last?: number;
    frames: number;
    slow: number;
    worst: number;
}

export const NO_FRAMES: FrameCounts = { frames: 0, slow: 0, worst: 0 };

export function countFrame(counts: FrameCounts, timestamp: number): FrameCounts {
    if (counts.last === undefined) return { ...counts, last: timestamp };
    const duration = timestamp - counts.last;
    return {
        last: timestamp,
        frames: counts.frames + 1,
        slow: counts.slow + Number(duration >= SLOW_FRAME_THRESHOLD_MS),
        worst: Math.max(counts.worst, duration),
    };
}

/** The view's context: how many frames it drew, the share that were slow, and the longest. */
export function frameSummary({ frames, slow, worst }: FrameCounts) {
    return {
        frames,
        slow_frames: slow,
        slow_frame_percent: frames ? Math.round((1000 * slow) / frames) / 10 : 0,
        worst_frame_ms: Math.round(worst),
    };
}
