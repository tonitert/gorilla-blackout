import { scaleDrinks } from '../../../drinkMultiplier';

export type NumberStyleName =
	| 'plain'
	| 'label'
	| 'give'
	| 'penalty'
	| 'red3d'
	| 'wheelYellow'
	| 'wheelStencil'
	| 'wheelWhite'
	| 'wheelPink';

type Font = 'Archivo Black' | 'Ultra';

export interface NumberStyle {
	font: Font;
	fill: string;
	stroke?: string;
	/** Outline thickness on the outside of the glyph, relative to the height of the box. */
	outline?: number;
	/** The box was measured including the outline, so the glyph has to be drawn smaller. */
	outlineInBox?: boolean;
	/** Where a number that is longer than the original one grows to. */
	grow: 'right' | 'center';
	filter?: string;
}

export interface NumberSlot {
	/** Amount of drinks before the multiplier. */
	base: number;
	style: NumberStyleName;
	x: number;
	y: number;
	width: number;
	height: number;
	/** Widest the number may get before it is shrunk. Defaults depend on the style. */
	maxWidth?: number;
	/** Degrees clockwise around the center of the box. */
	rotate?: number;
	suffix?: string;
}

export const numberStyles: Record<NumberStyleName, NumberStyle> = {
	plain: { font: 'Archivo Black', fill: '#000', grow: 'right' },
	label: { font: 'Ultra', fill: '#02001a', grow: 'center' },
	give: {
		font: 'Ultra',
		fill: '#f00',
		stroke: '#000',
		outline: 0.045,
		outlineInBox: true,
		grow: 'center'
	},
	penalty: {
		font: 'Archivo Black',
		fill: '#ff0a1e',
		stroke: '#000',
		outline: 0.09,
		grow: 'right'
	},
	red3d: {
		font: 'Archivo Black',
		fill: '#dc2338',
		stroke: '#f0808a',
		outline: 0.008,
		grow: 'center',
		filter:
			'drop-shadow(-0.02em 0.02em 0 #8f1524) drop-shadow(-0.02em 0.02em 0 #6d0f1b) drop-shadow(-0.03em 0.04em 0.04em rgb(0 0 0 / 0.6))'
	},
	wheelYellow: {
		font: 'Archivo Black',
		fill: '#ffd815',
		stroke: '#000',
		outline: 0.12,
		grow: 'center',
		filter: 'drop-shadow(0 0 0.15em #000)'
	},
	wheelStencil: {
		font: 'Ultra',
		fill: '#ffd815',
		stroke: '#000',
		outline: 0.1,
		grow: 'center',
		filter: 'drop-shadow(0 0 0.12em #000)'
	},
	wheelWhite: {
		font: 'Archivo Black',
		fill: '#fff',
		stroke: '#000',
		outline: 0.06,
		grow: 'right',
		filter: 'drop-shadow(0 0 0.15em #000)'
	},
	wheelPink: {
		font: 'Archivo Black',
		fill: '#ff14ff',
		stroke: '#000',
		outline: 0.09,
		grow: 'right'
	}
};

// Sizes in em. `ink` is the visible part of a digit, `advance` includes the space around it.
const fontMetrics: Record<Font, { height: number; ink: number; advance: number; dot: number }> = {
	'Archivo Black': { height: 0.71, ink: 0.585, advance: 0.667, dot: 0.333 },
	Ultra: { height: 0.745, ink: 0.69, advance: 0.735, dot: 0.328 }
};

const defaultMaxGrowth = { right: 2.3, center: 1.6 };

export interface NumberLayout {
	text: string;
	style: NumberStyle;
	fontSize: number;
	strokeWidth: number;
	transform: string;
	/** Baseline relative to the center of the box, before the transform. */
	baseline: number;
	/** Drawn width in image pixels. */
	width: number;
}

/** Fits the multiplied number into the place the original number had in the artwork. */
export function layoutNumber(slot: NumberSlot, multiplier: number): NumberLayout {
	const style = numberStyles[slot.style];
	const font = fontMetrics[style.font];
	const value = String(scaleDrinks(slot.base, multiplier));
	const text = value + (slot.suffix ?? '');
	const outline = (style.outline ?? 0) * slot.height;
	const inset = style.outlineInBox ? outline : 0;
	const boxWidth = slot.width - 2 * inset;
	const boxHeight = slot.height - 2 * inset;

	const fontSize = boxHeight / font.height;
	const baseDigits = String(slot.base).length;
	// Horizontal stretch that makes the font as wide as the original lettering.
	const stretch = boxWidth / (fontSize * (font.ink + (baseDigits - 1) * font.advance));

	const digitsWidth = fontSize * stretch * (font.ink + (value.length - 1) * font.advance);
	const maxWidth =
		(slot.maxWidth ?? slot.width * (baseDigits > 1 ? 1.3 : defaultMaxGrowth[style.grow])) -
		2 * inset;
	// Narrow the number first and only reduce its height by the square root, so it stays readable.
	const shrink = Math.min(1, maxWidth / digitsWidth);
	const scaleX = stretch * shrink;
	const scaleY = Math.sqrt(shrink);
	const width = digitsWidth * shrink + (slot.suffix?.length ?? 0) * font.dot * fontSize * scaleX;

	const centerX = slot.x + slot.width / 2;
	const centerY = slot.y + slot.height / 2;
	const shift = style.grow === 'right' ? (width - boxWidth) / 2 : 0;

	return {
		text,
		style,
		fontSize,
		strokeWidth: outline * 2,
		transform:
			`translate(${centerX} ${centerY}) rotate(${slot.rotate ?? 0}) ` +
			`translate(${shift} 0) scale(${scaleX} ${scaleY})`,
		baseline: boxHeight / 2,
		width
	};
}

/** Center of the area the numbers cover, in percent of the image. */
export function getNumbersCenter(
	slots: NumberSlot[],
	size: { width: number; height: number }
): { x: number; y: number } {
	if (slots.length === 0) return { x: 50, y: 50 };
	const left = Math.min(...slots.map((slot) => slot.x));
	const right = Math.max(...slots.map((slot) => slot.x + slot.width));
	const top = Math.min(...slots.map((slot) => slot.y));
	const bottom = Math.max(...slots.map((slot) => slot.y + slot.height));
	return {
		x: ((left + right) / 2 / size.width) * 100,
		y: ((top + bottom) / 2 / size.height) * 100
	};
}
