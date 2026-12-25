<script setup lang="ts">
import type { RunSettings } from "@/api/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatNumber } from "@/lib/format";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{
	settings: RunSettings | null;
	/** Speed limit of the course. Without it the limit of the run is shown, but not compared */
	speedLimit?: number;
}>();

const { t } = useI18n();

// Defaults of the game's convars
const DEFAULTS = {
	purist: true,
	puristWallrun: true,
	kickGlitch: 2,
	speedLimit: 325,
	gravity: 600,
	airAccelerate: 10,
	overdrive: true,
	rollSpeedLoss: true,
	dropkick: true,
	quakeJump: true,
	sideStep: true,
	totsugeki: true,
	totsugekiSpam: false,
	totsugekiHeading: false,
	totsugekiDir: false,
	quickturnGround: false,
};
type Key = keyof typeof DEFAULTS;

const KICK_GLITCH = ["off", "original", "mirrorsEdge"];

const valueText = (key: Key, value: boolean | number) => {
	if (typeof value === "boolean") return t(value ? "runSettings.on" : "runSettings.off");
	if (key === "kickGlitch" && KICK_GLITCH[value]) return t(`runSettings.kickGlitchModes.${KICK_GLITCH[value]}`);

	return formatNumber(value);
};

const rows = computed(() =>
	(Object.keys(DEFAULTS) as Key[]).flatMap(key => {
		const value = props.settings?.[key];
		if (value === undefined) return [];

		const expected = key === "speedLimit" ? (props.speedLimit ?? value) : DEFAULTS[key];

		return [{ key, text: valueText(key, value), custom: value !== expected }];
	}),
);
const customCount = computed(() => rows.value.filter(r => r.custom).length);

const summary = computed(() => {
	if (customCount.value) return t("runSettings.custom", { n: customCount.value });

	return t(props.settings?.changed ? "runSettings.switched" : "runSettings.default");
});
</script>

<template>
	<span v-if="!settings" class="text-muted-foreground">{{ $t("runSettings.unknown") }}</span>
	<Popover v-else>
		<PopoverTrigger as-child>
			<button
				type="button"
				class="cursor-pointer underline decoration-dotted underline-offset-4 hover:text-hl"
				:class="!customCount && !settings.changed && 'text-muted-foreground'"
			>
				{{ summary }}
			</button>
		</PopoverTrigger>
		<PopoverContent align="end" class="space-y-2 text-sm">
			<p v-if="settings.changed">{{ $t("runSettings.changedText") }}</p>
			<dl class="space-y-1">
				<div
					v-for="row in rows"
					:key="row.key"
					class="flex justify-between gap-4"
					:class="row.custom ? 'font-semibold' : 'text-muted-foreground'"
				>
					<dt>{{ $t(`runSettings.names.${row.key}`) }}</dt>
					<dd class="text-right">{{ row.text }}</dd>
				</div>
			</dl>
		</PopoverContent>
	</Popover>
</template>
