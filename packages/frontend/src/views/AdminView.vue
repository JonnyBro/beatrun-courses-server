<script setup lang="ts">
import { getStats } from "@/api";
import AdminCourses from "@/components/admin/AdminCourses.vue";
import AdminLog from "@/components/admin/AdminLog.vue";
import AdminPendingRecords from "@/components/admin/AdminPendingRecords.vue";
import AdminRecords from "@/components/admin/AdminRecords.vue";
import AdminUsers from "@/components/admin/AdminUsers.vue";
import StatTile from "@/components/common/StatTile.vue";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRouteQuery } from "@/composables/useRouteQuery";
import { formatNumber } from "@/lib/format";
import { useQuery } from "@tanstack/vue-query";
import { Box, Download, Play } from "@lucide/vue";

const tab = useRouteQuery("tab", "users");
const tabs = [
	{ value: "users", label: "admin.tabs.users" },
	{ value: "courses", label: "admin.tabs.courses" },
	{ value: "records", label: "admin.tabs.times" },
	{ value: "pending", label: "admin.tabs.pending" },
	{ value: "log", label: "admin.tabs.log" },
];

const { data: stats } = useQuery({ queryKey: ["stats"], queryFn: getStats });
</script>

<template>
	<div class="space-y-6">
		<div class="space-y-1">
			<h1 class="hud-title text-4xl">{{ $t("admin.title") }}</h1>
			<p class="text-muted-foreground">{{ $t("admin.subtitle") }}</p>
		</div>

		<section class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
			<StatTile
				:label="$t('admin.stats.users')"
				:value="formatNumber(stats?.users)"
				:tip="$t('admin.tips.users')"
			/>
			<StatTile
				:icon="Box"
				:label="$t('admin.stats.courses')"
				:value="formatNumber(stats?.courses)"
				:tip="$t('admin.tips.courses')"
			/>
			<StatTile :label="$t('admin.stats.maps')" :value="formatNumber(stats?.maps)" :tip="$t('admin.tips.maps')" />
			<StatTile
				:label="$t('admin.stats.times')"
				:value="formatNumber(stats?.records)"
				:tip="$t('admin.tips.times')"
			/>
			<StatTile
				:icon="Play"
				:label="$t('admin.stats.runs')"
				:value="formatNumber(stats?.runs)"
				:tip="$t('admin.tips.runs')"
			/>
			<StatTile
				:icon="Download"
				:label="$t('admin.stats.downloads')"
				:value="formatNumber(stats?.downloads)"
				:tip="$t('admin.tips.downloads')"
			/>
		</section>

		<Tabs v-model="tab" class="space-y-4">
			<Select v-model="tab">
				<SelectTrigger class="w-full font-hud uppercase sm:hidden" :aria-label="$t('admin.title')">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem v-for="t in tabs" :key="t.value" :value="t.value" class="font-hud uppercase">
						{{ $t(t.label) }}
					</SelectItem>
				</SelectContent>
			</Select>
			<TabsList class="max-sm:hidden">
				<TabsTrigger v-for="t in tabs" :key="t.value" :value="t.value">{{ $t(t.label) }}</TabsTrigger>
			</TabsList>
			<TabsContent value="users"><AdminUsers /></TabsContent>
			<TabsContent value="courses"><AdminCourses /></TabsContent>
			<TabsContent value="records"><AdminRecords /></TabsContent>
			<TabsContent value="pending"><AdminPendingRecords /></TabsContent>
			<TabsContent value="log"><AdminLog /></TabsContent>
		</Tabs>
	</div>
</template>
