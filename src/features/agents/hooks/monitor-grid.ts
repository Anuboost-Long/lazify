import { useLayoutEffect, useState, type RefObject } from "react";

import type { MonitorColumns, MonitorPanel, MonitorPanelDimensions } from "./use-monitor-panels";
import { MIN_WIDTH_PX } from "./use-panel-resize";

const GAP = 16;
const ROW = 352;
type Panel = Pick<MonitorPanel, "runId" | "size" | "dimensions">;

export function useMonitorWidth(ref: RefObject<HTMLDivElement | null>) {
	const [width, setWidth] = useState(0);
	useLayoutEffect(() => {
		const grid = ref.current;
		if (!grid) return;
		const measure = () => setWidth(grid.clientWidth);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(grid);
		return () => observer.disconnect();
	}, [ref]);
	return width;
}

export function monitorGrid(
	width: number,
	choice: MonitorColumns,
	panels: Panel[],
	resizing: { runId: string; dimensions: MonitorPanelDimensions } | null = null,
) {
	const capacity = Math.max(1, Math.floor((width + GAP) / (MIN_WIDTH_PX + GAP)));
	const preferred = choice === "auto" ? (width >= 1200 && panels.length > 3 ? 3 : 2) : choice;
	const columns = Math.min(capacity, preferred, Math.max(1, panels.length));
	const available = width - GAP * (columns - 1);
	const cells = panels.map((panel) => {
		const dimensions = resizing?.runId === panel.runId ? resizing.dimensions : panel.dimensions;
		const wide = panel.size === "wide" || panel.size === "large";
		const tall = panel.size === "tall" || panel.size === "large";
		return {
			dimensions,
			active: resizing?.runId === panel.runId,
			span: wide && (!dimensions || dimensions.width > (available / columns) * 1.5) ? Math.min(2, columns) : 1,
			rows: dimensions ? (dimensions.height >= ROW * 1.5 + GAP / 2 ? 2 : 1) : tall ? 2 : 1,
			row: 0,
			col: 0,
		};
	});

	// Fill both rows with the first flexible panel, preserving manual sizes.
	if (
		columns === 2 &&
		cells.length === 3 &&
		panels.every((panel) => panel.size === "default") &&
		cells.every((cell) => cell.rows === 1)
	) {
		const flexible = cells.find((cell) => !cell.dimensions);
		if (flexible) flexible.rows = 2;
	}

	// With a tall panel last, reserve the right column before placing the
	// second short panel. Otherwise the tall one would start a new row.
	const order = [...cells];
	if (
		columns === 2 &&
		cells.length === 3 &&
		cells.every((c) => c.span === 1) &&
		cells[2].rows === 2 &&
		cells[0].rows === 1 &&
		cells[1].rows === 1
	) {
		[order[1], order[2]] = [order[2], order[1]];
	}

	// Find the first free rectangle, including gaps left by earlier wide panels.
	const occupied: boolean[][] = [];
	for (const cell of order) {
		for (let i = 0; ; i++) {
			const row = Math.floor(i / columns);
			const col = i % columns;
			if (col + cell.span > columns) continue;
			if (occupied.slice(row, row + cell.rows).some((line) => line.slice(col, col + cell.span).some(Boolean))) continue;
			cell.row = row;
			cell.col = col;
			for (let r = row; r < row + cell.rows; r++) {
				occupied[r] ??= Array(columns).fill(false);
				occupied[r].fill(true, col, col + cell.span);
			}
			break;
		}
	}

	// A drag moves a shared track boundary. Reserve a usable terminal for
	// each neighbour and divide the unclaimed pixels among flexible tracks.
	const widths = Array<number>(columns).fill(available / columns);
	const heights = occupied.map(() => ROW);
	const manual = cells
		.filter((cell) => cell.dimensions)
		.sort(
			(a, b) => Number(a.active) - Number(b.active) || (a.dimensions?.updatedAt ?? 0) - (b.dimensions?.updatedAt ?? 0),
		);
	for (const { col, row, rows, span, dimensions } of manual) {
		if (!dimensions) continue;
		const height = (dimensions.height - (rows - 1) * GAP) / rows;
		heights.fill(height, row, row + rows);
		if (span === columns) continue;
		const desired = dimensions.width - (span - 1) * GAP;
		const used = Math.max(span * MIN_WIDTH_PX, Math.min(desired, available - (columns - span) * MIN_WIDTH_PX));
		widths.fill((available - used) / (columns - span));
		widths.fill(used / span, col, col + span);
	}

	return {
		columns,
		style: {
			gap: GAP,
			gridTemplateColumns: widths.map((w) => w + "px").join(" "),
			gridTemplateRows: heights.map((h) => h + "px").join(" ") || "100%",
		},
		placements: cells.map(({ col, row, span, rows }) => ({
			gridColumn: `${col + 1} / span ${span}`,
			gridRow: `${row + 1} / span ${rows}`,
		})),
	};
}
