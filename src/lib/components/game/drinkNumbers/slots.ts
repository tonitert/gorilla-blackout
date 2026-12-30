import type { NumberSlot } from './layout';

// The artwork has blank areas where the drink amounts go. These are the boxes, in pixels of the
// image they belong to, that the original number filled. Update them if the artwork changes.

export const tileImageSize = { width: 512, height: 512 };
export const boardImageSize = { width: 2500, height: 2500 };
export const wheelImageSize = { width: 1314, height: 1324 };

export const tileNumbers = {
	drink2: [{ base: 2, style: 'label', x: 214, y: 202, width: 80, height: 117 }],
	drink3: [{ base: 3, style: 'label', x: 206, y: 202, width: 95, height: 118 }],
	drink4: [{ base: 4, style: 'label', x: 190, y: 209, width: 100, height: 122 }],
	drink5: [{ base: 5, style: 'label', x: 209, y: 218, width: 88, height: 107 }],
	paskaHeitto: [
		{ base: 5, style: 'penalty', x: 368, y: 340, width: 58, height: 90, maxWidth: 104 }
	],
	mostDrunkDrinks: [{ base: 3, style: 'plain', x: 353, y: 349, width: 52, height: 66 }],
	leastDrunkDrinks: [{ base: 5, style: 'plain', x: 347, y: 347, width: 52, height: 64 }],
	give3: [{ base: 3, style: 'give', x: 185, y: 203, width: 142, height: 232, maxWidth: 170 }],
	give6: [{ base: 6, style: 'give', x: 303, y: 131, width: 166, height: 242, maxWidth: 174 }],
	give9: [{ base: 9, style: 'give', x: 152, y: 168, width: 196, height: 284, maxWidth: 206 }],
	everyoneDrinks: [{ base: 2, style: 'plain', x: 343, y: 272, width: 51, height: 63 }],
	everyoneDrinksExceptYou: [
		{ base: 3, style: 'plain', x: 299, y: 212, width: 46, height: 60, suffix: '...' }
	],
	rightDrinks: [{ base: 3, style: 'plain', x: 338, y: 330, width: 46, height: 59 }],
	leftDrinks: [{ base: 3, style: 'plain', x: 348, y: 334, width: 52, height: 61 }],
	onetwothree: [
		{ base: 1, style: 'red3d', x: 92, y: 146, width: 96, height: 200 },
		{ base: 2, style: 'red3d', x: 192, y: 146, width: 122, height: 200 },
		{ base: 3, style: 'red3d', x: 310, y: 146, width: 122, height: 200 }
	]
} satisfies Record<string, NumberSlot[]>;

export const boardNumbers: NumberSlot[] = [
	// Tile 1
	{ base: 5, style: 'penalty', x: 272, y: 2006, width: 35, height: 43, maxWidth: 63 },
	// Tile 2
	{ base: 2, style: 'label', x: 179, y: 1661, width: 49, height: 72 },
	// Tile 3
	{ base: 2, style: 'plain', x: 256, y: 1408, width: 31, height: 38 },
	// Tile 6
	{ base: 2, style: 'label', x: 180, y: 473, width: 49, height: 72 },
	// Tile 9
	{ base: 2, style: 'label', x: 774, y: 179, width: 49, height: 72 },
	// Tile 11
	{ base: 3, style: 'label', x: 1367, y: 181, width: 57, height: 72 },
	// Tile 12
	{ base: 2, style: 'plain', x: 1744, y: 228, width: 31, height: 38 },
	// Tile 15
	{ base: 3, style: 'give', x: 2250, y: 502, width: 80, height: 133, maxWidth: 96 },
	// Tile 16
	{ base: 3, style: 'label', x: 2260, y: 767, width: 57, height: 72 },
	// Tile 19
	{ base: 3, style: 'label', x: 2260, y: 1660, width: 57, height: 72 },
	// Tile 20
	{ base: 4, style: 'label', x: 2250, y: 1965, width: 59, height: 73 },
	// Tile 24
	{ base: 4, style: 'label', x: 1356, y: 2260, width: 60, height: 73 },
	// Tile 26
	{ base: 4, style: 'label', x: 758, y: 2260, width: 61, height: 73 },
	// Tile 27
	{ base: 3, style: 'plain', x: 548, y: 2326, width: 28, height: 35 },
	// Tile 28
	{ base: 6, style: 'give', x: 529, y: 1894, width: 96, height: 165, maxWidth: 101 },
	// Tile 31
	{ base: 4, style: 'label', x: 461, y: 1068, width: 59, height: 73 },
	// Tile 35
	{ base: 4, style: 'label', x: 1060, y: 480, width: 59, height: 73 },
	// Tile 36
	{ base: 3, style: 'plain', x: 1452, y: 565, width: 30, height: 39 },
	// Tile 40
	{ base: 5, style: 'label', x: 1965, y: 1075, width: 53, height: 65 },
	// Tile 42
	{ base: 3, style: 'plain', x: 2041, y: 1740, width: 28, height: 35 },
	// Tile 44
	{ base: 9, style: 'give', x: 1614, y: 1946, width: 94, height: 162, maxWidth: 99 },
	// Tile 45
	{ base: 5, style: 'plain', x: 1449, y: 2044, width: 31, height: 38 },
	// Tile 46
	{ base: 5, style: 'label', x: 1072, y: 1966, width: 53, height: 65 },
	// Tile 48
	{ base: 1, style: 'red3d', x: 698, y: 1615, width: 57, height: 120 },
	{ base: 2, style: 'red3d', x: 758, y: 1615, width: 73, height: 120 },
	{ base: 3, style: 'red3d', x: 828, y: 1615, width: 73, height: 120 },
	// Tile 49
	{ base: 5, style: 'label', x: 771, y: 1372, width: 53, height: 65 },
	// Tile 50
	{ base: 3, style: 'plain', x: 823, y: 1073, width: 28, height: 35, suffix: '...' }
];

export const wheelNumbers: NumberSlot[] = [
	{ base: 10, style: 'wheelYellow', x: 940, y: 408, width: 52, height: 26, rotate: 46 },
	{ base: 10, style: 'wheelYellow', x: 397, y: 344, width: 52, height: 26, rotate: -42 },
	{ base: 50, style: 'wheelStencil', x: 262, y: 727, width: 112, height: 60, rotate: -97 },
	{ base: 5, style: 'wheelWhite', x: 534.5, y: 901, width: 21, height: 38, rotate: 190 },
	{ base: 10, style: 'wheelPink', x: 868, y: 951, width: 46, height: 36, rotate: 177 }
];
