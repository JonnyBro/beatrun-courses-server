<script setup lang="ts">
import Hint from "@/components/common/Hint.vue";
import type { Medal } from "@/lib/medals";
import { Medal as MedalSvg } from "@lucide/vue";

defineProps<{ medal: Medal | undefined }>();

const COLORS: Record<Medal, string> = {
	author: "text-emerald-500",
	gold: "text-gold",
	silver: "text-silver",
	bronze: "text-bronze",
};
</script>

<template>
	<Hint v-if="medal" :text="$t(`course.medals.${medal}`)">
		<MedalSvg class="inline size-4 cursor-help" :class="COLORS[medal]" :aria-label="$t(`course.medals.${medal}`)" />
	</Hint>
</template>
