# Live area size while selecting — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While the user drags the area frame on the globe, show its size in km next to it, and turn the frame red with advice when a side exceeds 150 km.

**Architecture:** `Globe.tsx` already draws the frame as a DOM element and has `boxUnder`; it gains an optional `describeFrame` prop (words from React) and a label inside the frame, refreshed once per animation frame. A pure `liveSize` in `data/area.ts` decides the numbers and the over-limit flag.

**Tech Stack:** React 19, TypeScript, three.js globe, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-live-area-size-design.md`

## Global Constraints

- Copy in uk and en (`frontend/src/i18n/area.ts`, `select` block).
- Limit is `MAX_SIDE_KM` (150) from `data/area.ts`; same size maths as the after-release summary (`boxSize`).
- Behaviour after release unchanged.
- Commands from `frontend/`: `npx vitest run <file>`, `npx tsc -b`, `npm run lint`.

## Review Focus

1. Frame dragged partly over space → size of the part on the Earth; wholly over space → "not on the Earth yet", no numbers.
2. Very fast dragging → at most one `boxUnder` per animation frame.
3. Frame near the bottom edge → label stays visible.

---

### Task 1: Live size label

**Files:**
- Modify: `frontend/src/data/area.ts`, `frontend/src/data/area.test.ts` (create if missing), `frontend/src/components/Globe.tsx`, `frontend/src/pages/Explore.tsx`, `frontend/src/i18n/area.ts`, `frontend/src/styles/ui.css`

**Interfaces:**
- Produces: `liveSize(b: Box): { width: number; height: number; over: boolean }` (over = max(width, height) > MAX_SIDE_KM); Globe prop `describeFrame?: (box: GlobeBox | null) => { text: string; over: boolean }`; copy `select.live(size: string)`, `select.liveOver(size: string, max: number)`, `select.liveNone`.

- [ ] **Step 1: Failing test** `liveSize`: 1°×1° at 46.7°N → width ≈ 76.4, height ≈ 111.3, over false; 2° tall → over true; 2.5° wide at 46.7°N (≈ 191 km) → over true.
- [ ] **Step 2: Run** `npx vitest run src/data/area.test.ts` — FAIL (not exported).
- [ ] **Step 3: Implement** `liveSize` with `boxSize`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Globe** — label `<span class="globe__frame-size">` inside the frame; in `onSelectMove` schedule one rAF that runs `boxUnder` on the current rectangle and sets the label text and `globe__frame--over`; hide the label on `endSelect`. Label below the frame's bottom-left corner, above it when the frame's bottom is within 40 px of the canvas bottom.
- [ ] **Step 6: Explore** passes `describeFrame` built from `liveSize`, the page's number format and the new copy.
- [ ] **Step 7: Verify** `npx tsc -b`, `npm run lint`; browser: drag small, large (>150 km) and off-Earth frames on `/`.
- [ ] **Step 8: Commit** `"Globe: the area frame shows its size while dragging, red over 150 km"`.
