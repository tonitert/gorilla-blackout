<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { initLocale } from '$lib/i18n/locale.svelte';
	import LanguageSwitcher from '$lib/components/ui/LanguageSwitcher.svelte';
	import SettingsMenu from '$lib/components/ui/SettingsMenu.svelte';
	import { initSettings } from '$lib/settings/settings.svelte';

	let { children } = $props();

	onMount(() => {
		initLocale();
		initSettings();
	});
</script>

<div class="app">
	<div class="fixed top-2 right-2 z-50 flex gap-1 rounded-md bg-black/60 p-1">
		<LanguageSwitcher />
		<SettingsMenu />
	</div>
	<main>
		{@render children()}
	</main>
</div>
