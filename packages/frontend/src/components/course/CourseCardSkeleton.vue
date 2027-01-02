<script setup lang="ts">
import { Skeleton } from "@/components/ui/skeleton";
import { isCourseList } from "@/lib/courseView";
</script>

<template>
	<div class="hud-panel flex overflow-hidden" :class="!isCourseList && 'flex-col'">
		<Skeleton class="rounded-none" :class="isCourseList ? 'w-24 shrink-0 sm:w-44' : 'aspect-video w-full'" />
		<div class="flex flex-1 flex-col gap-3 p-3">
			<Skeleton class="h-5 w-2/3" />
			<Skeleton class="h-4 w-1/2" />
			<Skeleton class="h-8 w-full" />
		</div>
	</div>
</template>
