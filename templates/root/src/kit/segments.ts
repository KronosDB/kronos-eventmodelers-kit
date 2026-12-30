/**
 * Only what a processor is created with. From then on its token rows say how many segments it has: changing this
 * number changes no processor that has run, `splitSegment` and `mergeSegment` on the running processor do. A power
 * of two.
 */
export const startingSegments = 8
