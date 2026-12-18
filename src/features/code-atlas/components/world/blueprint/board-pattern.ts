import type { AppTheme } from "../../../hooks/use-app-theme";

/** Pixels per world unit in the texture. */
const UNIT = 32;

interface Ink {
	plate: string;
	/** The faint structure: hatching, dots, rings. */
	faint: string;
	/** The marks that should read at a glance: ticks and corner marks. */
	strong: string;
}

const INKS: Record<AppTheme, Ink> = {
	dark: { plate: "#0e1730", faint: "rgba(120,160,230,0.32)", strong: "rgba(160,195,250,0.62)" },
	light: { plate: "#dde5f2", faint: "rgba(70,100,165,0.30)", strong: "rgba(50,80,150,0.60)" },
};

/** Where the pads stand: the ring `ringPositions` lays them on, so the pattern says "things orbit here". */
const RING_RADIUS = 12;
const MARGIN = 2.4;

function hatchMargin(ctx: CanvasRenderingContext2D, width: number, height: number, ink: Ink) {
	const band = MARGIN * UNIT;
	ctx.save();
	ctx.beginPath();
	ctx.rect(0, 0, width, height);
	ctx.rect(band, band, width - band * 2, height - band * 2);
	ctx.clip("evenodd");
	ctx.strokeStyle = ink.faint;
	ctx.lineWidth = 1;
	for (let offset = -height; offset < width; offset += 8) {
		ctx.beginPath();
		ctx.moveTo(offset, height);
		ctx.lineTo(offset + height, 0);
		ctx.stroke();
	}
	ctx.restore();
}

function dotMatrix(ctx: CanvasRenderingContext2D, width: number, height: number, ink: Ink) {
	ctx.fillStyle = ink.faint;
	for (let x = MARGIN * UNIT; x < width - MARGIN * UNIT; x += UNIT * 2)
		for (let y = MARGIN * UNIT; y < height - MARGIN * UNIT; y += UNIT * 2) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
}

function orbits(ctx: CanvasRenderingContext2D, cx: number, cy: number, ink: Ink) {
	ctx.strokeStyle = ink.faint;
	ctx.lineWidth = 2;
	for (const radius of [RING_RADIUS * 0.5, RING_RADIUS, RING_RADIUS * 1.5]) {
		ctx.setLineDash(radius === RING_RADIUS ? [18, 10] : [4, 8]);
		ctx.beginPath();
		ctx.arc(cx, cy, radius * UNIT, 0, Math.PI * 2);
		ctx.stroke();
	}
	ctx.setLineDash([]);
	ctx.strokeStyle = ink.strong;
	ctx.lineWidth = 2;
	for (let degrees = 0; degrees < 360; degrees += 15) {
		const angle = (degrees * Math.PI) / 180;
		const long = degrees % 90 === 0 ? 0.9 : 0.4;
		const inner = (RING_RADIUS - long / 2) * UNIT;
		const outer = (RING_RADIUS + long / 2) * UNIT;
		ctx.beginPath();
		ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
		ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
		ctx.stroke();
	}
}

function cornerMarks(ctx: CanvasRenderingContext2D, width: number, height: number, ink: Ink) {
	const inset = MARGIN * UNIT;
	const arm = 1.6 * UNIT;
	ctx.strokeStyle = ink.strong;
	ctx.lineWidth = 3;
	for (const [x, y, dx, dy] of [
		[inset, inset, 1, 1],
		[width - inset, inset, -1, 1],
		[inset, height - inset, 1, -1],
		[width - inset, height - inset, -1, -1],
	] as const) {
		ctx.beginPath();
		ctx.moveTo(x + dx * arm, y);
		ctx.lineTo(x, y);
		ctx.lineTo(x, y + dy * arm);
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(x + dx * 0.55 * UNIT, y + dy * 0.55 * UNIT, 0.22 * UNIT, 0, Math.PI * 2);
		ctx.stroke();
	}
	ctx.lineWidth = 1.5;
	ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
}

/** Draws the drafting-sheet surface a blueprint board stands on: hatched margin, dot matrix, orbit rings with compass ticks and corner marks. */
export function drawBoardPattern(canvas: HTMLCanvasElement, theme: AppTheme, units: { width: number; depth: number }) {
	const width = Math.round(units.width * UNIT);
	const height = Math.round(units.depth * UNIT);
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const ink = INKS[theme];
	ctx.fillStyle = ink.plate;
	ctx.fillRect(0, 0, width, height);
	hatchMargin(ctx, width, height, ink);
	dotMatrix(ctx, width, height, ink);
	orbits(ctx, width / 2, height / 2, ink);
	cornerMarks(ctx, width, height, ink);
}
