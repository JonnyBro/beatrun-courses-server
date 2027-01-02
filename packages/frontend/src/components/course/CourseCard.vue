<script setup lang="ts">
import { courseFileUrl } from "@/api";
import type { Course } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCopy } from "@/composables/useCopy";
import { isCourseList } from "@/lib/courseView";
import { displayName, formatCompact, formatDateTime, formatNumber, formatRelative } from "@/lib/format";
import { Box, Copy, Download, Play, type LucideIcon } from "@lucide/vue";
import { computed } from "vue";
import CoursePreview from "./CoursePreview.vue";

const props = defineProps<{ course: Course }>();

const { copy } = useCopy();

// Short numbers on the card, the exact value and what it means in the tooltip
const stats = computed<Array<{ icon: LucideIcon; value: number; tip: string }>>(() => [
	{ icon: Download, value: props.course.downloadCount, tip: "card.downloadsTip" },
	{ icon: Play, value: props.course.runsCount, tip: "card.runsTip" },
	{ icon: Box, value: props.course.elementsCount, tip: "card.elementsTip" },
]);
</script>

<template>
	<!-- No overflow-hidden in the list, it cuts off the stripe of hud-edge -->
	<article
		class="group hud-panel flex transition-colors hover:border-hl"
		:class="isCourseList ? 'hud-edge' : 'flex-col overflow-hidden'"
	>
		<RouterLink :to="{ name: 'course', params: { code: course.code } }" class="absolute inset-0 z-0">
			<span class="sr-only">{{ $t("card.open", { name: course.name }) }}</span>
		</RouterLink>

		<div
			class="pointer-events-none relative"
			:class="isCourseList ? 'w-24 shrink-0 border-r sm:w-44' : 'aspect-video w-full border-b'"
		>
			<CoursePreview :preview="course.preview" :map-name="course.mapName" class="absolute inset-0">
				<span
					v-if="!isCourseList"
					class="absolute bottom-0 left-0 max-w-full truncate bg-black/70 px-2 py-0.5 font-hud text-sm text-white"
				>
					{{ course.mapName }}
				</span>
			</CoursePreview>
		</div>

		<div class="flex min-w-0 flex-1 flex-col gap-2.5 p-3">
			<div class="space-y-1">
				<h3
					class="line-clamp-2 text-lg leading-tight font-semibold break-words group-hover:text-hl"
					:title="course.name"
				>
					{{ course.name }}
				</h3>
				<div class="flex gap-1.5 text-sm text-muted-foreground">
					<RouterLink
						:to="{ name: 'user', params: { steamId: course.author.steamId } }"
						class="relative z-10 truncate hover:text-hl"
					>
						{{ displayName(course.author) }}
					</RouterLink>
					<span aria-hidden="true">-</span>
					<span class="shrink-0" :title="formatDateTime(course.uploadedAt)">
						{{ formatRelative(course.uploadedAt) }}
					</span>
				</div>
				<p v-if="isCourseList" class="truncate font-hud text-sm text-muted-foreground" :title="course.mapName">
					{{ course.mapName }}
				</p>
			</div>

			<div
				class="mt-auto flex flex-col gap-2.5"
				:class="isCourseList && 'sm:flex-row sm:items-center sm:justify-between sm:gap-4'"
			>
				<div class="flex min-w-0 gap-2">
					<Tooltip>
						<TooltipTrigger as-child>
							<button
								class="relative z-10 flex h-8 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 border border-foreground/30 px-2 font-hud text-sm transition-colors hover:border-hl hover:text-hl"
								@click="copy(course.code, $t('card.codeCopied', { code: course.code }))"
							>
								<span class="truncate">{{ course.code }}</span>
								<Copy class="size-3.5 shrink-0" />
							</button>
						</TooltipTrigger>
						<TooltipContent>{{ $t("card.copyCode") }}</TooltipContent>
					</Tooltip>
					<Tooltip>
						<TooltipTrigger as-child>
							<Button
								as="a"
								:href="courseFileUrl(course.code)"
								download
								variant="outline"
								size="icon-sm"
								class="relative z-10"
								:aria-label="$t('card.downloadFile')"
							>
								<Download />
							</Button>
						</TooltipTrigger>
						<TooltipContent>{{ $t("card.downloadFile") }}</TooltipContent>
					</Tooltip>
				</div>

				<div class="flex shrink-0 items-center gap-4 font-hud text-sm text-muted-foreground">
					<Tooltip v-for="stat in stats" :key="stat.tip">
						<TooltipTrigger as-child>
							<span
								class="relative z-10 flex cursor-default items-center gap-1.5"
								tabindex="0"
								:aria-label="$t(stat.tip, { n: formatNumber(stat.value) })"
							>
								<component :is="stat.icon" class="size-3.5" />
								{{ formatCompact(stat.value) }}
							</span>
						</TooltipTrigger>
						<TooltipContent>{{ $t(stat.tip, { n: formatNumber(stat.value) }) }}</TooltipContent>
					</Tooltip>
				</div>
			</div>
		</div>
	</article>
</template>
