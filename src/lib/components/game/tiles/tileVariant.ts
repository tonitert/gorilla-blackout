import type { Component } from 'svelte';
import type { ElementProps } from './elements/elementProps';
import type { NumberSlot } from '../drinkNumbers/layout';
import { resolveText, type LocalizedText } from '../../../i18n/text';

export type ActiveTileTrigger = 'landing' | 'moveStart';

export interface TileVariantSource {
	image?: string;
	numbers?: NumberSlot[];
	message?: LocalizedText;
	customElement?: Component<
		ElementProps & Record<string, unknown>,
		{ onActionButtonClick?: () => void }
	>;
	props?: Record<string, unknown>;
	moveStartMessage?: LocalizedText;
	moveStartElement?: Component<
		ElementProps & Record<string, unknown>,
		{ onActionButtonClick?: () => void }
	>;
	moveStartProps?: Record<string, unknown>;
}

export interface ActiveTileView {
	image?: string;
	numbers?: NumberSlot[];
	message?: string;
	element?: Component<ElementProps & Record<string, unknown>, { onActionButtonClick?: () => void }>;
	props?: Record<string, unknown>;
}

/** Whether a tile opens right away, or stays closed until the player's next turn starts. */
export function opensTile(
	tile: { activatesNextTurn?: boolean } | undefined,
	trigger: ActiveTileTrigger
): boolean {
	if (!tile) return false;
	return trigger === 'moveStart' || !tile.activatesNextTurn;
}

export function selectActiveTileView(
	tile: TileVariantSource,
	trigger: ActiveTileTrigger | null,
	drinkMultiplier?: number
): ActiveTileView {
	const usesMoveStartVariant = trigger === 'moveStart' && tile.moveStartElement;

	return {
		image: tile.image,
		numbers: tile.numbers,
		// Resolved here (inside Game's $derived) so tile text follows the selected language.
		message: resolveText(
			usesMoveStartVariant ? (tile.moveStartMessage ?? tile.message) : tile.message,
			drinkMultiplier
		),
		element: usesMoveStartVariant ? tile.moveStartElement : tile.customElement,
		props: usesMoveStartVariant ? tile.moveStartProps : tile.props
	};
}
