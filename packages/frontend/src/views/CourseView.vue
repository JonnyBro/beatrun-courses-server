<script setup lang="ts">
import { courseFileUrl, deleteCourse, getCourse, getCourseRecords } from "@/api";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import Hint from "@/components/common/Hint.vue";
import PaginationBar from "@/components/common/PaginationBar.vue";
import PositionBadge from "@/components/common/PositionBadge.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import StatTile from "@/components/common/StatTile.vue";
import UserLink from "@/components/common/UserLink.vue";
import CoursePreview from "@/components/course/CoursePreview.vue";
import MedalIcon from "@/components/course/MedalIcon.vue";
import RunSettings from "@/components/course/RunSettings.vue";
import UpdateCourseDialog from "@/components/course/UpdateCourseDialog.vue";
import HudIcon from "@/components/icons/HudIcon.vue";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/composables/useAuth";
import { useCopy } from "@/composables/useCopy";
import { usePageTitle } from "@/composables/usePageTitle";
import {
	formatDate,
	formatDateTime,
	formatGap,
	formatNumber,
	formatRelative,
	formatTime,
	formatTimePrecise,
	workshopUrl,
} from "@/lib/format";
import { getMedal, MEDALS, medalTime } from "@/lib/medals";
import { DEFAULTS, settingText, type SettingKey } from "@/lib/runSettings";
import { getErrorMessage } from "@/plugins/axios";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { AxiosError } from "axios";
import { ExternalLink, FileUp, Trash2 } from "@lucide/vue";
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const PER_PAGE = 25;

const route = useRoute();
const router = useRouter();
const queryClient = useQueryClient();
const { me } = useAuth();
const { copy } = useCopy();
const { t } = useI18n();

const code = computed(() => String(route.params.code));
const page = ref(1);

const course = useQuery({
	queryKey: ["course", code],
	queryFn: () => getCourse(code.value),
});

const records = useQuery({
	queryKey: ["course-records", code, page],
	queryFn: () => getCourseRecords(code.value, { page: page.value, limit: PER_PAGE }),
	placeholderData: keepPreviousData,
});

const notFound = computed(
	() => course.error.value instanceof AxiosError && course.error.value.response?.status === 404,
);

usePageTitle(() => course.data.value?.name);

const deleteOpen = ref(false);
const updateOpen = ref(false);
const removal = useMutation({
	mutationFn: () => deleteCourse(code.value),
	onSuccess: async () => {
		toast.success(t("course.deleted"));
		deleteOpen.value = false;
		await queryClient.invalidateQueries({ queryKey: ["courses"] });
		await router.push({ name: "home" });
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const rules = computed(() =>
	(Object.keys(DEFAULTS) as SettingKey[]).flatMap(key => {
		const value = course.data.value?.rules?.[key];

		return value === undefined ? [] : [{ key, text: settingText(t, key, value) }];
	}),
);

const isMine = (steamId: string) => me.value?.steamId === steamId;
</script>

<template>
	<ErrorState v-if="course.isError.value && !notFound" :error="course.error.value" @retry="course.refetch()" />

	<EmptyState v-else-if="notFound" :title="$t('course.notFound')" :description="$t('course.notFoundText', { code })">
		<Button as-child variant="outline" size="sm" class="mt-2">
			<RouterLink :to="{ name: 'home' }">{{ $t("common.backToCourses") }}</RouterLink>
		</Button>
	</EmptyState>

	<div v-else-if="course.isPending.value" class="space-y-6">
		<div class="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
			<Skeleton class="aspect-video w-full" />
			<div class="space-y-3">
				<Skeleton class="h-10 w-2/3" />
				<Skeleton class="h-5 w-1/3" />
				<Skeleton class="h-11 w-56" />
			</div>
		</div>
		<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
			<Skeleton v-for="i in 8" :key="i" class="h-20" />
		</div>
	</div>

	<div v-else-if="course.data.value" class="space-y-10">
		<section class="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
			<CoursePreview
				:preview="course.data.value.preview"
				:map-name="course.data.value.mapName"
				class="hud-panel aspect-video w-full"
			/>

			<div class="flex min-w-0 flex-col gap-4">
				<div class="space-y-2">
					<p class="font-hud text-base text-muted-foreground">
						{{ course.data.value.mapName }}
						<template v-if="course.data.value.speedLimit">
							| {{ $t("course.speedLimit", { n: course.data.value.speedLimit }) }}
						</template>
					</p>
					<h1 class="font-hud text-4xl leading-tight break-words">{{ course.data.value.name }}</h1>
					<p class="text-muted-foreground">
						<i18n-t keypath="course.byline">
							<template #author>
								<UserLink :user="course.data.value.author" :avatar="false" class="text-foreground" />
							</template>
							<template #when>
								<Hint :text="formatDateTime(course.data.value.uploadedAt)">
									<span class="cursor-help underline decoration-dotted underline-offset-4">
										{{ formatRelative(course.data.value.uploadedAt) }}
									</span>
								</Hint>
							</template>
						</i18n-t>
						|
						<Hint :text="$t('course.tips.version')">
							<span class="cursor-help underline decoration-dotted underline-offset-4">
								{{ $t("course.version", { n: course.data.value.revision }) }}
							</span>
						</Hint>
						<template v-if="course.data.value.updatedAt">
							|
							<Hint :text="formatDateTime(course.data.value.updatedAt)">
								<span class="cursor-help underline decoration-dotted underline-offset-4">
									{{ $t("course.updated", { when: formatRelative(course.data.value.updatedAt) }) }}
								</span>
							</Hint>
						</template>
						<template v-if="course.data.value.mapTitle"> | {{ course.data.value.mapTitle }}</template>
					</p>
				</div>

				<Hint :text="$t('card.copyCode')">
					<button
						class="hud-panel hud-edge flex max-w-full cursor-pointer items-center gap-3 self-start px-4 py-2 text-left font-hud text-2xl transition-colors hover:border-hl hover:text-hl"
						@click="copy(course.data.value.code, $t('course.codeCopied'))"
					>
						{{ course.data.value.code }}
						<HudIcon name="copy" class="size-4" />
					</button>
				</Hint>

				<div class="flex flex-wrap items-stretch gap-2">
					<Button
						as="a"
						:href="courseFileUrl(course.data.value.code)"
						download
						variant="outline"
						class="h-auto"
					>
						<HudIcon name="downloads" />
						{{ $t("course.downloadFile") }}
					</Button>
					<Button
						v-if="course.data.value.workshopId"
						as="a"
						:href="workshopUrl(course.data.value.workshopId)"
						target="_blank"
						rel="noopener"
						variant="outline"
						class="h-auto"
					>
						<ExternalLink />
						{{ $t("course.workshop") }}
					</Button>
					<Button
						v-if="course.data.value.canDelete"
						variant="outline"
						class="h-auto"
						@click="updateOpen = true"
					>
						<FileUp />
						{{ $t("course.update.button") }}
					</Button>
					<Button
						v-if="course.data.value.canDelete"
						variant="destructive"
						class="h-auto"
						@click="deleteOpen = true"
					>
						<Trash2 />
						{{ $t("common.delete") }}
					</Button>
				</div>

				<div class="space-y-3 border-t pt-4">
					<p class="hud-title text-base">{{ $t("course.play.title") }}</p>
					<ol class="space-y-1.5">
						<li class="flex gap-3">
							<span class="w-4 shrink-0 text-muted-foreground">1.</span>
							<i18n-t keypath="course.play.map" tag="span">
								<template #map
									><b class="font-semibold">{{ course.data.value.mapName }}</b></template
								>
							</i18n-t>
						</li>
						<li class="flex gap-3">
							<span class="w-4 shrink-0 text-muted-foreground">2.</span>
							<i18n-t keypath="course.play.code" tag="span">
								<template #key><b class="font-semibold">F4</b></template>
								<template #code
									><b class="font-semibold">{{ course.data.value.code }}</b></template
								>
							</i18n-t>
						</li>
					</ol>
					<i18n-t keypath="course.play.file" tag="p" class="text-sm text-muted-foreground">
						<template #path>
							<span class="rounded-sm bg-muted px-1 py-0.5 break-all text-foreground"
								>garrysmod/data/beatrun/courses/{{ course.data.value.mapName }}/</span
							>
						</template>
					</i18n-t>
				</div>
			</div>
		</section>

		<section class="grid grid-cols-2 gap-3 md:grid-cols-4">
			<StatTile
				:label="$t('course.stats.record')"
				:value="formatTime(course.data.value.bestTime)"
				:hint="formatTimePrecise(course.data.value.bestTime)"
				:tip="$t('course.tips.record')"
			/>
			<StatTile
				:label="$t('course.stats.average')"
				:value="formatTime(course.data.value.averageTime)"
				:tip="$t('course.tips.average')"
			/>
			<StatTile
				:label="$t('course.stats.players')"
				:value="formatNumber(course.data.value.players)"
				:tip="$t('course.tips.players')"
			/>
			<StatTile
				icon="plays"
				:label="$t('course.stats.runs')"
				:value="formatNumber(course.data.value.runsCount)"
				:tip="$t('course.tips.runs')"
			/>
			<StatTile
				icon="downloads"
				:label="$t('course.stats.downloads')"
				:value="formatNumber(course.data.value.downloadCount)"
				:tip="$t('course.tips.downloads')"
			/>
			<StatTile
				:label="$t('course.stats.checkpoints')"
				:value="formatNumber(course.data.value.checkpoints)"
				:tip="$t('course.tips.checkpoints')"
			/>
			<StatTile
				icon="objects"
				:label="$t('course.stats.elements')"
				:value="formatNumber(course.data.value.elementsCount)"
				:hint="
					course.data.value.props !== null
						? $t('course.stats.elementsHint', {
								props: course.data.value.props,
								entities: course.data.value.entities,
							})
						: undefined
				"
				:tip="$t('course.tips.elements')"
			/>
			<StatTile
				:label="$t('course.stats.uploaded')"
				:value="formatDate(course.data.value.uploadedAt)"
				:tip="formatDateTime(course.data.value.uploadedAt)"
				class="[&>span:nth-child(2)]:text-xl"
			/>
		</section>

		<section v-if="course.data.value.addons.length" class="space-y-4">
			<SectionTitle :title="$t('course.addons.title')" :subtitle="$t('course.addons.hint')" />
			<div class="flex flex-wrap gap-2">
				<Button
					v-for="addon in course.data.value.addons"
					:key="addon.id"
					as="a"
					:href="workshopUrl(addon.id)"
					target="_blank"
					rel="noopener"
					variant="outline"
				>
					<ExternalLink />
					{{ addon.title ?? addon.id }}
				</Button>
			</div>
		</section>

		<section v-if="rules.length" class="space-y-4">
			<SectionTitle :title="$t('course.rules.title')" :subtitle="$t('course.rules.hint')" />
			<dl class="hud-panel grid gap-x-10 gap-y-1 px-4 py-3 sm:grid-cols-2">
				<div v-for="rule in rules" :key="rule.key" class="flex justify-between gap-4">
					<dt class="text-muted-foreground">{{ $t(`runSettings.names.${rule.key}`) }}</dt>
					<dd class="text-right">{{ rule.text }}</dd>
				</div>
			</dl>
		</section>

		<section v-if="course.data.value.authorTime" class="space-y-4">
			<SectionTitle :title="$t('course.medals.title')" :subtitle="$t('course.medals.hint')" />
			<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
				<StatTile v-for="medal in MEDALS" :key="medal" :label="$t(`course.medals.${medal}`)" value="">
					<span class="flex items-center gap-2">
						<MedalIcon :medal="medal" />
						{{ formatTime(medalTime(medal, course.data.value.authorTime)) }}
					</span>
				</StatTile>
			</div>
		</section>

		<section class="space-y-4">
			<SectionTitle
				:title="$t('course.leaderboard')"
				:subtitle="
					records.data.value
						? `${$t('course.leaderboardHint')} ${$t('course.worth', { n: records.data.value.worth })}`
						: $t('course.leaderboardHint')
				"
			>
				<div
					v-if="records.data.value?.mine"
					class="hud-panel hud-edge flex items-center gap-3 px-3 py-1.5 font-hud text-base"
				>
					<span class="text-muted-foreground uppercase">{{ $t("course.you") }}</span>
					<PositionBadge :position="records.data.value.mine.position" />
					<span>{{ formatTime(records.data.value.mine.time) }}</span>
				</div>
			</SectionTitle>

			<ErrorState v-if="records.isError.value" :error="records.error.value" @retry="records.refetch()" />

			<div v-else-if="records.isPending.value" class="space-y-2">
				<Skeleton v-for="i in 5" :key="i" class="h-10 w-full" />
			</div>

			<EmptyState
				v-else-if="!records.data.value?.items.length"
				:title="$t('course.noRuns')"
				:description="$t('course.noRunsText')"
			/>

			<template v-else>
				<div
					class="hud-panel table-cards overflow-x-auto"
					:class="records.isPlaceholderData.value && 'opacity-60'"
				>
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead class="w-20">{{ $t("table.place") }}</TableHead>
								<TableHead>{{ $t("table.player") }}</TableHead>
								<TableHead class="text-right">{{ $t("table.time") }}</TableHead>
								<TableHead class="text-right">{{ $t("table.gap") }}</TableHead>
								<TableHead class="text-right">{{ $t("table.settings") }}</TableHead>
								<TableHead class="text-right sm:max-md:hidden">{{ $t("table.points") }}</TableHead>
								<TableHead class="text-right sm:max-md:hidden">{{ $t("table.runs") }}</TableHead>
								<TableHead class="text-right sm:max-lg:hidden">{{ $t("table.when") }}</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							<TableRow
								v-for="record in records.data.value.items"
								:key="record.id"
								:class="isMine(record.player.steamId) && 'bg-hl/10 hover:bg-hl/15'"
							>
								<TableCell><PositionBadge :position="record.position" star /></TableCell>
								<TableCell data-main class="max-w-56"><UserLink :user="record.player" /></TableCell>
								<TableCell class="text-right font-hud text-base">
									<span class="mr-2 empty:hidden">
										<MedalIcon :medal="getMedal(record.time, course.data.value.authorTime)" />
									</span>
									<Hint :text="formatTimePrecise(record.time)">
										<span class="cursor-help">{{ formatTime(record.time) }}</span>
									</Hint>
								</TableCell>
								<TableCell
									:data-label="$t('table.gap')"
									class="text-right font-hud text-base text-muted-foreground max-sm:empty:hidden"
								>
									{{ formatGap(record.time, course.data.value.bestTime ?? record.time) ?? "" }}
								</TableCell>
								<TableCell :data-label="$t('table.settings')" class="text-right">
									<RunSettings
										:settings="record.settings"
										:speed-limit="course.data.value.speedLimit || 325"
										:rules="course.data.value.rules"
									/>
								</TableCell>
								<TableCell
									:data-label="$t('table.points')"
									class="text-right font-hud text-base sm:max-md:hidden"
									>{{ record.points }}</TableCell
								>
								<TableCell
									:data-label="$t('table.runs')"
									class="text-right font-hud text-base sm:max-md:hidden"
									>{{ record.runs }}</TableCell
								>
								<TableCell
									:data-label="$t('table.when')"
									class="text-right text-muted-foreground sm:max-lg:hidden"
								>
									<Hint :text="formatDateTime(record.updatedAt)">
										<span class="cursor-help">{{ formatRelative(record.updatedAt) }}</span>
									</Hint>
								</TableCell>
							</TableRow>
						</TableBody>
					</Table>
				</div>
				<PaginationBar v-model="page" :total="records.data.value.total" :per-page="PER_PAGE" />
			</template>
		</section>

		<UpdateCourseDialog v-model:open="updateOpen" :course="course.data.value" />

		<ConfirmDialog
			v-model:open="deleteOpen"
			:title="$t('course.deleteTitle')"
			:description="$t('course.deleteText', { name: course.data.value.name, code: course.data.value.code })"
			:confirm-text="$t('common.delete')"
			:loading="removal.isPending.value"
			@confirm="removal.mutate()"
		/>
	</div>
</template>
