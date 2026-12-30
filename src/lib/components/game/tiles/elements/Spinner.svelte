<script lang="ts" module>
	import { ElementProps } from './elementProps';
	import type { LocalizedText } from '$lib/i18n/text';
	import type { NumberSlot } from '../../drinkNumbers/layout';
	export class SpinnerOption<T extends Record<string, any>> {
		name?: LocalizedText;
		element?: Component<T>;
		props?: T;

		constructor(name?: LocalizedText, element?: Component<T>, props?: T) {
			this.name = name;
			this.element = element;
			this.props = props;
		}
	}

	export class SpinnerProps extends ElementProps {
		animation?: boolean;
		options: SpinnerOption<any>[] = [];
		spinsBeforeStop?: number;
		spinnerImage: string = '';
		spinnerNumbers?: NumberSlot[] = [];
		spinnerImageSize?: { width: number; height: number };
		animationDuration?: number = 0;
		topOffset?: number = 0;
		riggedRandom?: number = undefined;
		depth?: number = 0;
	}
</script>

<script lang="ts">
	import { getRandomNumber, wait } from '$lib/helpers/wait';
	import { onMount, type Component } from 'svelte';
	import Overlay from '$lib/components/ui/Overlay.svelte';
	import RajuOsoitin from '$lib/assets/RajuOsoitin.png';
	import animationUrl from '$lib/assets/video/rajupyora.mp4';
	import {
		getSpinnerButtonText,
		getSpinnerLayerVisibility,
		getSpinResult,
		type SpinnerStage
	} from './advancedTileState';
	import { playSpinnerIntroWithSound } from './spinnerVideo';
	import {
		advancePointer,
		getWheelAngle,
		hasPassedOption,
		kickPointer,
		restingPointer
	} from './wheelPointer';
	import { playWheelTick, unlockWheelSound } from './wheelSound';
	import { resolveText } from '$lib/i18n/text';
	import { defaultDrinkMultiplier } from '$lib/drinkMultiplier';
	import DrinkNumbers from '../../drinkNumbers/DrinkNumbers.svelte';
	import { m } from '$lib/paraglide/messages';

	const {
		players,
		setActionButtonText,
		options,
		spinsBeforeStop = 6,
		animation = false,
		spinnerImage,
		spinnerNumbers = [],
		spinnerImageSize,
		animationDuration = 15000,
		topOffset = 0,
		riggedRandom = undefined,
		tileState,
		setTileState,
		canAct = true,
		depth = 0,
		drinkMultiplier = defaultDrinkMultiplier
	}: SpinnerProps = $props();

	const stageKey = `spin_${depth}_stage`;
	const resultKey = `spin_${depth}_result`;

	// Lets the tile finish fading in, so the intro starts from a fully black screen.
	const waitBeforeAnimation = 1200;
	const introFallbackMs = 20000;
	let stage = $state<SpinnerStage>('starting');
	let video: HTMLVideoElement | null = $state(null);
	let wheel: HTMLElement | null = $state(null);
	let pointer = $state.raw(restingPointer);
	let spinDegrees = $state(0);
	let chosen = $state(0);
	let selectedSpinFloat = $state<number | null>(null);
	let addedElementInstance = $state<{ onActionButtonClick?: () => void } | undefined>(undefined);
	let videoPlaybackFailed = $state(false);
	const visibleLayers = $derived(getSpinnerLayerVisibility(stage, animation));
	const isWheelTurned = $derived(stage === 'spinning' || stage === 'result');

	const wheelOptions = options.length;

	function setStage(nextStage: SpinnerStage, options: { broadcast?: boolean } = {}) {
		const { broadcast = canAct } = options;

		stage = nextStage;
		setActionButtonText?.(getSpinnerButtonText(nextStage));

		if (broadcast) {
			setTileState?.((prev) =>
				prev[stageKey] === nextStage ? prev : { ...prev, [stageKey]: nextStage }
			);
		}
	}

	function setSpinResult(spinFloat: number, options: { broadcast?: boolean } = {}) {
		const { broadcast = canAct } = options;
		const result = getSpinResult(spinFloat, wheelOptions, spinsBeforeStop);

		selectedSpinFloat = result.spinFloat;
		chosen = result.chosen;
		spinDegrees = result.spinDegrees;

		if (broadcast) {
			setTileState?.((prev) =>
				prev[resultKey] === result.spinFloat ? prev : { ...prev, [resultKey]: result.spinFloat }
			);
		}
	}

	function completeIntro() {
		if (!canAct) return;
		if (stage !== 'waitingForAnimation' && stage !== 'animationPlaying') return;
		setStage('waitingForSpin');
	}

	onMount(() => {
		let cancelled = false;

		if (!canAct) {
			setActionButtonText?.(getSpinnerButtonText(stage));
			return;
		}

		const initialize = async () => {
			const remoteResult = tileState?.[resultKey];
			const remoteStage = tileState?.[stageKey];

			if (typeof remoteResult === 'number') {
				setSpinResult(remoteResult, { broadcast: false });
			} else {
				setSpinResult(riggedRandom !== undefined ? riggedRandom : getRandomNumber(0, wheelOptions));
			}

			if (typeof remoteStage === 'string') {
				setStage(remoteStage as SpinnerStage, { broadcast: false });
				return;
			}

			if (!animation) {
				setStage('waitingForSpin');
				return;
			}

			setStage('waitingForAnimation');
			await wait(waitBeforeAnimation);

			if (cancelled) return;

			setStage('animationPlaying');
		};

		void initialize();

		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		const remoteResult = tileState?.[resultKey];

		if (typeof remoteResult === 'number' && remoteResult !== selectedSpinFloat) {
			setSpinResult(remoteResult, { broadcast: false });
		}
	});

	$effect(() => {
		const remoteStage = tileState?.[stageKey];

		if (typeof remoteStage === 'string' && remoteStage !== stage) {
			setStage(remoteStage as SpinnerStage, { broadcast: false });
		}
	});

	$effect(() => {
		if (stage !== 'animationPlaying') {
			videoPlaybackFailed = false;
			return;
		}

		let cancelled = false;
		const currentVideo = video;
		const timeoutId = setTimeout(() => {
			if (!cancelled) {
				completeIntro();
			}
		}, introFallbackMs);

		videoPlaybackFailed = false;

		if (currentVideo) {
			void playSpinnerIntroWithSound(currentVideo).then((played) => {
				if (cancelled || played) return;
				videoPlaybackFailed = true;
				completeIntro();
			});
		}

		return () => {
			cancelled = true;
			clearTimeout(timeoutId);
			currentVideo?.pause();
		};
	});

	// Follows the wheel as it is drawn, so ticks match what is seen on every player's device.
	$effect(() => {
		if (!isWheelTurned || !wheel) return;

		const turningWheel = wheel;
		let previousAngle = getWheelAngle(turningWheel);
		let previousTime = performance.now();
		let frameId = requestAnimationFrame(follow);
		unlockWheelSound();

		function follow(time: number) {
			const angle = getWheelAngle(turningWheel);
			const elapsedSeconds = Math.max(0, time - previousTime) / 1000;

			if (hasPassedOption(previousAngle, angle, wheelOptions)) {
				pointer = kickPointer(pointer);
				playWheelTick();
			}
			pointer = advancePointer(pointer, elapsedSeconds);
			previousAngle = angle;
			previousTime = time;

			const isSettled =
				stage === 'result' &&
				pointer === restingPointer &&
				turningWheel.getAnimations().length === 0;
			if (!isSettled) frameId = requestAnimationFrame(follow);
		}

		return () => {
			cancelAnimationFrame(frameId);
			pointer = restingPointer;
		};
	});

	export function onActionButtonClick() {
		if (!canAct) return;
		if (stage === 'waitingForSpin') {
			unlockWheelSound();
			setStage('spinning');
		}
		addedElementInstance?.onActionButtonClick?.();
	}
</script>

{#if animation}
	<link rel="preload" as="video" href={animationUrl} type="video/mp4" />
	<link rel="preload" as="image" href={spinnerImage} />
{/if}

<div class="absolute inset-0 isolate bg-black" data-testid="spinner-stage">
	{#if visibleLayers.showIntro}
		<div class="absolute inset-0 z-20 bg-black" data-testid="spinner-intro">
			<!-- svelte-ignore a11y_media_has_caption -->
			<video
				playsInline
				preload="auto"
				controls={false}
				bind:this={video}
				class="absolute inset-0 h-full w-full bg-black object-contain"
				data-testid="spinner-intro-video"
				onended={() => {
					completeIntro();
				}}
				onerror={() => {
					videoPlaybackFailed = true;
					completeIntro();
				}}
			>
				<source src={animationUrl} type="video/mp4" />
			</video>
			{#if videoPlaybackFailed}
				<div class="absolute inset-0 flex items-center justify-center bg-black/45">
					<p class="rounded bg-black/70 px-4 py-2 text-center text-white">
						{m.wheel_preparing()}
					</p>
				</div>
			{/if}
		</div>
	{/if}

	{#if visibleLayers.showWheel}
		<div class="absolute inset-0 z-10 overflow-hidden" data-testid="spinner-wheel">
			<div
				bind:this={wheel}
				style="transition-duration: {animationDuration}ms; background-image: url({spinnerImage}); transform: rotate(-{isWheelTurned
					? spinDegrees
					: 0}deg);"
				class="aspect-square h-full w-full bg-contain transition-transform ease-[cubic-bezier(.25,-.01,.07,1)]"
				ontransitionend={() => {
					if (!canAct || stage !== 'spinning') return;
					setStage('result');
				}}
			>
				{#if spinnerImageSize}
					<DrinkNumbers
						slots={spinnerNumbers}
						size={spinnerImageSize}
						multiplier={drinkMultiplier}
					/>
				{/if}
			</div>
			<img
				class="absolute left-1/2 z-1 w-[10%] origin-[50%_37%] translate-x-[-50%] object-contain"
				style="top: {topOffset}%; rotate: {pointer.angle}deg;"
				data-testid="spinner-pointer"
				src={RajuOsoitin}
				alt={m.wheel_pointer_alt()}
			/>
		</div>
	{/if}

	{#if visibleLayers.showResult}
		<div class="absolute inset-0 z-30">
			<Overlay
				message={resolveText(options[chosen].name, drinkMultiplier)}
				AddedElement={options[chosen].element}
				customElementProps={{
					...options[chosen].props,
					tileState,
					setTileState,
					canAct,
					drinkMultiplier
				}}
				bind:addedElementInstance
			/>
		</div>
	{/if}
</div>
