import type { playerImages } from './components/game/playerImages';
import { randomId } from './helpers/randomId';

export class Player {
	position: number;
	id: string;

	constructor(
		public name: string,
		public image: keyof typeof playerImages | 'default',
		position?: number,
		id?: string
	) {
		this.position = position || 0; // Default starting position
		this.id = id || randomId();
	}
}
