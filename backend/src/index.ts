import Fastify from 'fastify';
import cors from '@fastify/cors';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { reconcileClientState, withPlayers } from './players.js';

const port = Number(process.env.PORT ?? 3001);
const app = Fastify({ logger: true });
await app.register(cors, { origin: true });

const playerSchema = z.object({
	name: z.string().min(1).max(100),
	image: z.string().min(1)
});

const gamePlayerSchema = z.object({
	id: z.string(),
	name: z.string(),
	image: z.string(),
	position: z.number().int().nonnegative()
});

// Keep in sync with src/lib/drinkMultiplier.ts in the frontend.
const defaultDrinkMultiplier = 1;
const drinkMultiplierSchema = z.number().min(0.5).max(3).multipleOf(0.5);

const settingsSchema = z.object({
	playerId: z.string(),
	drinkMultiplier: drinkMultiplierSchema
});

const gameStateSchema = z.object({
	players: z.array(gamePlayerSchema),
	turn: z.number().int().nonnegative(),
	currentTurnPlayerId: z.string().nullable(),
	turnInProgress: z.boolean(),
	turnOwnerId: z.string().nullable(),
	phase: z.enum(['idle', 'rolling', 'tile']),
	activeTilePosition: z.number().int().nonnegative().nullable(),
	activeTileTrigger: z.enum(['landing', 'moveStart']).nullable(),
	activeTileSessionId: z.number().int().nonnegative(),
	diceValue: z.number().int().min(1).max(6).nullable(),
	tileState: z.record(z.string(), z.unknown()).nullable(),
	inGame: z.boolean(),
	drinkMultiplier: drinkMultiplierSchema.default(defaultDrinkMultiplier),
	spacebarTooltipShown: z.boolean(),
	version: z.number(),
	versionAvailable: z.string().nullable()
});

type Player = z.infer<typeof playerSchema> & { id: string; position: number };
type GameState = z.infer<typeof gameStateSchema>;

type Lobby = {
	code: string;
	hostId: string;
	players: Player[];
	inGame: boolean;
	drinkMultiplier: number;
	state: GameState | null;
	pendingRoll: number | null;
};

type RemovePlayerResult = {
	removed: boolean;
	removedWasHost: boolean;
	hostReassigned: boolean;
	lobbyClosed: boolean;
	gameEnded: boolean;
};

const lobbies = new Map<string, Lobby>();
const maxLateJoinPosition = 54;

const generateCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();

const publicLobby = (lobby: Lobby) => ({
	code: lobby.code,
	hostId: lobby.hostId,
	players: lobby.players,
	inGame: lobby.inGame,
	drinkMultiplier: lobby.drinkMultiplier
});

const createInitialGameState = (lobby: Lobby): GameState => ({
	players: lobby.players,
	turn: 0,
	currentTurnPlayerId: lobby.players[0]?.id ?? null,
	turnInProgress: false,
	turnOwnerId: null,
	phase: 'idle',
	activeTilePosition: null,
	activeTileTrigger: null,
	activeTileSessionId: 0,
	diceValue: null,
	tileState: null,
	inGame: true,
	drinkMultiplier: lobby.drinkMultiplier,
	spacebarTooltipShown: false,
	version: 1,
	versionAvailable: null
});

function calculateLateJoinPosition(players: Player[]): number {
	if (players.length === 0) {
		return 0;
	}

	return Math.min(
		Math.floor(players.reduce((sum, player) => sum + player.position, 0) / players.length),
		maxLateJoinPosition
	);
}

function broadcastLobby(lobby: Lobby) {
	io.to(lobby.code).emit('lobby:update', publicLobby(lobby));
}

function broadcastGameState(lobby: Lobby) {
	if (!lobby.state) {
		return;
	}

	io.to(lobby.code).emit('game:state', lobby.state);
}

function hasDuplicateImage(lobby: Lobby, playerId: string, image: string): boolean {
	if (image === 'default') return false;
	return lobby.players.some((player) => player.id !== playerId && player.image === image);
}

function removePlayerFromLobby(lobby: Lobby, targetPlayerId: string): RemovePlayerResult {
	const removedWasHost = lobby.hostId === targetPlayerId;
	const nextPlayers = lobby.players.filter((player) => player.id !== targetPlayerId);
	if (nextPlayers.length === lobby.players.length) {
		return {
			removed: false,
			removedWasHost,
			hostReassigned: false,
			lobbyClosed: false,
			gameEnded: false
		};
	}

	lobby.players = nextPlayers;

	const lobbyClosed = lobby.players.length === 0;
	if (lobbyClosed) {
		lobby.inGame = false;
		lobby.state = null;
		lobby.pendingRoll = null;
		return {
			removed: true,
			removedWasHost,
			hostReassigned: false,
			lobbyClosed: true,
			gameEnded: false
		};
	}

	let hostReassigned = false;
	if (removedWasHost) {
		hostReassigned = true;
		lobby.hostId = lobby.players[0].id;
	}

	const gameEnded = false;
	if (lobby.state) {
		lobby.state = withPlayers(
			lobby.state,
			lobby.state.players.filter((player) => player.id !== targetPlayerId)
		);
		if (lobby.state.phase !== 'rolling') {
			lobby.pendingRoll = null;
		}
	}

	return {
		removed: true,
		removedWasHost,
		hostReassigned,
		lobbyClosed: false,
		gameEnded
	};
}

app.post('/api/lobbies', async (request, reply) => {
	const parsed = playerSchema.safeParse(request.body);
	if (!parsed.success) {
		return reply.code(400).send({ error: parsed.error.message });
	}
	let code = generateCode();
	while (lobbies.has(code)) code = generateCode();
	const host: Player = { ...parsed.data, id: randomUUID(), position: 0 };
	const lobby: Lobby = {
		code,
		hostId: host.id,
		players: [host],
		inGame: false,
		drinkMultiplier: defaultDrinkMultiplier,
		state: null,
		pendingRoll: null
	};
	lobbies.set(code, lobby);
	return { code, playerId: host.id, lobby: publicLobby(lobby) };
});

app.post<{ Params: { code: string } }>('/api/lobbies/:code/join', async (request, reply) => {
	const parsed = playerSchema.safeParse(request.body);
	if (!parsed.success) {
		return reply.code(400).send({ error: parsed.error.message });
	}
	const code = request.params.code.toUpperCase();
	const lobby = lobbies.get(code);
	if (!lobby) return reply.code(404).send({ error: 'Lobby not found' });
	if (hasDuplicateImage(lobby, '', parsed.data.image)) {
		return reply.code(409).send({ error: 'Character already selected' });
	}
	const currentPlayers = lobby.state?.players ?? lobby.players;
	const player: Player = {
		...parsed.data,
		id: randomUUID(),
		position: lobby.inGame ? calculateLateJoinPosition(currentPlayers) : 0
	};
	lobby.players.push(player);
	if (lobby.state) {
		lobby.state = {
			...lobby.state,
			players: [...lobby.state.players, player]
		};
	}
	broadcastLobby(lobby);
	broadcastGameState(lobby);
	return { code, playerId: player.id, lobby: publicLobby(lobby) };
});

app.post<{ Params: { code: string }; Body: { playerId?: string; name?: string; image?: string } }>(
	'/api/lobbies/:code/player',
	async (request, reply) => {
		const code = request.params.code.toUpperCase();
		const lobby = lobbies.get(code);
		if (!lobby) return reply.code(404).send({ error: 'Lobby not found' });
		const playerId = request.body?.playerId;
		if (!playerId) return reply.code(400).send({ error: 'playerId required' });

		const player = lobby.players.find((p) => p.id === playerId);
		if (!player) return reply.code(404).send({ error: 'Player not found' });
		const statePlayer = lobby.state?.players.find((p) => p.id === playerId);

		if (request.body.name !== undefined) {
			const name = request.body.name.trim();
			if (name.length < 1 || name.length > 100)
				return reply.code(400).send({ error: 'Invalid name' });
			player.name = name;
			if (statePlayer) {
				statePlayer.name = name;
			}
		}

		if (request.body.image !== undefined) {
			const image = request.body.image.trim();
			if (!image) return reply.code(400).send({ error: 'Invalid image' });
			if (hasDuplicateImage(lobby, player.id, image)) {
				return reply.code(409).send({ error: 'Character already selected' });
			}
			player.image = image;
			if (statePlayer) {
				statePlayer.image = image;
			}
		}

		broadcastLobby(lobby);
		broadcastGameState(lobby);
		return { lobby: publicLobby(lobby) };
	}
);

app.post<{
	Params: { code: string };
	Body: { actorId?: string; targetPlayerId?: string };
}>('/api/lobbies/:code/player/remove', async (request, reply) => {
	const code = request.params.code.toUpperCase();
	const lobby = lobbies.get(code);
	if (!lobby) return reply.code(404).send({ error: 'Lobby not found' });

	const actorId = request.body?.actorId;
	const targetPlayerId = request.body?.targetPlayerId;
	if (!actorId || !targetPlayerId) {
		return reply.code(400).send({ error: 'actorId and targetPlayerId required' });
	}

	const actor = lobby.players.find((player) => player.id === actorId);
	if (!actor) return reply.code(403).send({ error: 'Actor not in lobby' });

	const target = lobby.players.find((player) => player.id === targetPlayerId);
	if (!target) return reply.code(404).send({ error: 'Player not found' });

	const actorIsHost = lobby.hostId === actorId;
	const actorRemovingSelf = actorId === targetPlayerId;
	if (!actorIsHost && !actorRemovingSelf) {
		return reply.code(403).send({ error: 'Not allowed to remove player' });
	}

	const result = removePlayerFromLobby(lobby, targetPlayerId);
	if (!result.removed) {
		return reply.code(404).send({ error: 'Player not found' });
	}

	if (result.lobbyClosed) {
		io.to(code).emit('lobby:closed');
		lobbies.delete(code);
		return {
			lobby: null,
			removedPlayerId: targetPlayerId,
			lobbyClosed: true,
			hostReassigned: false,
			gameEnded: result.gameEnded
		};
	}

	broadcastLobby(lobby);
	io.to(code).emit('lobby:player-removed', { playerId: targetPlayerId });
	broadcastGameState(lobby);

	return {
		lobby: publicLobby(lobby),
		removedPlayerId: targetPlayerId,
		lobbyClosed: false,
		hostReassigned: result.hostReassigned,
		gameEnded: result.gameEnded
	};
});

app.get<{ Params: { code: string } }>('/api/lobbies/:code', async (request, reply) => {
	const lobby = lobbies.get(request.params.code.toUpperCase());
	if (!lobby) return reply.code(404).send({ error: 'Lobby not found' });
	return { lobby: publicLobby(lobby) };
});

app.post<{ Params: { code: string } }>('/api/lobbies/:code/settings', async (request, reply) => {
	const parsed = settingsSchema.safeParse(request.body);
	if (!parsed.success) {
		return reply.code(400).send({ error: parsed.error.message });
	}
	const lobby = lobbies.get(request.params.code.toUpperCase());
	if (!lobby) return reply.code(404).send({ error: 'Lobby not found' });
	if (parsed.data.playerId !== lobby.hostId) {
		return reply.code(403).send({ error: 'Only host can change settings' });
	}
	lobby.drinkMultiplier = parsed.data.drinkMultiplier;
	if (lobby.state) {
		lobby.state = { ...lobby.state, drinkMultiplier: lobby.drinkMultiplier };
	}
	broadcastLobby(lobby);
	broadcastGameState(lobby);
	return { lobby: publicLobby(lobby) };
});

app.post<{ Params: { code: string }; Body: { playerId?: string } }>(
	'/api/lobbies/:code/start',
	async (request, reply) => {
		const code = request.params.code.toUpperCase();
		const lobby = lobbies.get(code);
		if (!lobby) return reply.code(404).send({ error: 'Lobby not found' });
		if (request.body?.playerId !== lobby.hostId)
			return reply.code(403).send({ error: 'Only host can start' });
		if (lobby.inGame) return reply.code(409).send({ error: 'Game already started' });
		lobby.inGame = true;
		lobby.state = createInitialGameState(lobby);
		lobby.pendingRoll = null;
		io.to(code).emit('lobby:update', publicLobby(lobby));
		io.to(code).emit('game:state', lobby.state);
		return { lobby: publicLobby(lobby), state: lobby.state };
	}
);

const server = await app.listen({ port, host: '0.0.0.0' });
const io = new Server(app.server, { cors: { origin: '*' } });

function buildSocketError(code: 'invalid_session' | 'lobby_closed' | 'player_removed') {
	const error = new Error(code) as Error & { data?: { code: string } };
	error.data = { code };
	return error;
}

function emitCurrentSocketState(socket: Socket, lobby: Lobby) {
	socket.emit('lobby:update', publicLobby(lobby));
	if (lobby.state) {
		socket.emit('game:state', lobby.state);
	}
	if (lobby.pendingRoll !== null) {
		socket.emit('game:roll', lobby.pendingRoll);
	}
}

io.use((socket, next) => {
	const code = (socket.handshake.auth.code as string | undefined)?.toUpperCase();
	const playerId = socket.handshake.auth.playerId as string | undefined;
	if (!code || !playerId) {
		next(buildSocketError('invalid_session'));
		return;
	}

	const lobby = lobbies.get(code);
	if (!lobby) {
		next(buildSocketError('lobby_closed'));
		return;
	}

	if (!lobby.players.find((player) => player.id === playerId)) {
		next(buildSocketError('player_removed'));
		return;
	}

	socket.data.code = code;
	socket.data.playerId = playerId;
	next();
});

io.on('connection', (socket) => {
	const code = socket.data.code as string;
	const playerId = socket.data.playerId as string;
	const lobby = lobbies.get(code);
	if (!lobby) {
		return;
	}
	socket.join(code);
	emitCurrentSocketState(socket, lobby);

	socket.on('game:state:request', () => {
		const nextLobby = lobbies.get(code);
		if (!nextLobby) {
			socket.emit('lobby:closed');
			socket.disconnect();
			return;
		}

		if (!nextLobby.players.find((player) => player.id === playerId)) {
			socket.emit('lobby:player-removed', { playerId });
			socket.disconnect();
			return;
		}

		emitCurrentSocketState(socket, nextLobby);
	});

	socket.on('game:state:update', (payload) => {
		if (!lobby.inGame || !payload) return;
		if ((payload as { actorId?: string }).actorId !== playerId) return;

		const candidateState = (payload as { state?: unknown }).state;
		const parsedState = gameStateSchema.safeParse(candidateState);
		if (!parsedState.success) return;

		const previous = lobby.state;
		const allowedActor = previous?.turnInProgress
			? previous.turnOwnerId
			: previous?.currentTurnPlayerId;
		if (allowedActor && allowedActor !== playerId) return;

		lobby.state = {
			...reconcileClientState(lobby.players, parsedState.data),
			// Set by the host through the settings endpoint, so a client can't revert it.
			drinkMultiplier: lobby.drinkMultiplier
		};
		lobby.players = lobby.state.players.map((player) => ({ ...player }));
		if (lobby.state.diceValue !== null) {
			lobby.pendingRoll = null;
		}
		io.to(code).emit('game:state', lobby.state);
	});

	socket.on('game:roll:request', (payload) => {
		if (!lobby.inGame || !lobby.state) return;
		if ((payload as { actorId?: string }).actorId !== playerId) return;

		const allowedActor = lobby.state.turnInProgress
			? lobby.state.turnOwnerId
			: lobby.state.currentTurnPlayerId;
		if (allowedActor && allowedActor !== playerId) return;
		if (lobby.state.phase !== 'rolling' || lobby.state.diceValue !== null) return;

		if (lobby.pendingRoll === null) {
			lobby.pendingRoll = Math.floor(Math.random() * 6) + 1;
		}
		io.to(code).emit('game:roll', lobby.pendingRoll);
	});
});

app.log.info(`Backend listening on ${server}`);
