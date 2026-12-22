<script setup lang="ts">
import { useWindowSize } from "@vueuse/core";
import { computed } from "vue";

const SEGMENT = 72;
const SAG = 20;
const PHASES = 3;
const COLORS = ["rgb(235 45 45)", "rgb(139 92 246)", "rgb(34 197 94)", "rgb(245 158 11)", "rgb(59 130 246)"];
const BULB_POSITIONS = [1 / 6, 1 / 2, 5 / 6];

const { width } = useWindowSize();

const segments = computed(() => Math.ceil(width.value / SEGMENT));
const wire = computed(() => `M0 0${` q${SEGMENT / 2} ${SAG} ${SEGMENT} 0`.repeat(segments.value)}`);

const bulbs = computed(() =>
	Array.from({ length: segments.value * BULB_POSITIONS.length }, (_, i) => {
		const t = BULB_POSITIONS[i % BULB_POSITIONS.length];
		return {
			x: (Math.floor(i / BULB_POSITIONS.length) + t) * SEGMENT,
			y: 2 * t * (1 - t) * SAG,
			color: COLORS[i % COLORS.length],
		};
	}),
);

const phases = computed(() =>
	Array.from({ length: PHASES }, (_, phase) => bulbs.value.filter((_, i) => i % PHASES === phase)),
);
</script>

<template>
	<div aria-hidden="true" class="pointer-events-none absolute inset-x-0 top-full h-6 overflow-hidden">
		<svg class="absolute inset-0 size-full fill-none stroke-muted-foreground/60">
			<path :d="wire" />
		</svg>
		<!-- One layer per phase, so only 3 elements are animated instead of every bulb -->
		<svg
			v-for="(phase, i) in phases"
			:key="i"
			class="garland-lights absolute inset-0 size-full"
			:style="{ animationDelay: `${(i * -4) / PHASES}s` }"
		>
			<g v-for="bulb in phase" :key="bulb.x" :transform="`translate(${bulb.x} ${bulb.y})`">
				<rect x="-1.5" y="-1" width="3" height="3" class="fill-muted-foreground" />
				<ellipse cy="5.5" rx="2.8" ry="4" :fill="bulb.color" />
			</g>
		</svg>
	</div>
</template>

<style scoped>
.garland-lights {
	filter: drop-shadow(0 1px 4px rgb(255 190 90 / 0.6));
	animation: twinkle 4s ease-in-out infinite;
}

@keyframes twinkle {
	50% {
		opacity: 0.35;
	}
}

@media (prefers-reduced-motion: reduce) {
	.garland-lights {
		animation: none;
	}
}
</style>
