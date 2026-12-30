<script lang="ts">
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { buttonVariants } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import { Switch } from '$lib/components/ui/switch';
	import { m } from '$lib/paraglide/messages';
	import { getSettings, updateSettings } from '$lib/settings/settings.svelte';
</script>

<Dialog.Root>
	<Dialog.Trigger
		class={buttonVariants({ variant: 'outline', size: 'sm' })}
		aria-label={m.settings_title()}
		data-testid="settings-button"
	>
		<SettingsIcon />
	</Dialog.Trigger>
	<Dialog.Content class="sm:max-w-[425px]">
		<Dialog.Header>
			<Dialog.Title>{m.settings_title()}</Dialog.Title>
		</Dialog.Header>
		<div class="flex items-center justify-between gap-4">
			<label for="setting-board-zoom" class="grow cursor-pointer">
				{m.settings_board_zoom()}
				<span id="setting-board-zoom-description" class="block text-sm text-muted-foreground">
					{m.settings_board_zoom_description()}
				</span>
			</label>
			<Switch
				id="setting-board-zoom"
				aria-label={m.settings_board_zoom()}
				aria-describedby="setting-board-zoom-description"
				bind:checked={() => getSettings().boardZoom, (boardZoom) => updateSettings({ boardZoom })}
			/>
		</div>
	</Dialog.Content>
</Dialog.Root>
