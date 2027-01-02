<script setup lang="ts">
import Hint from "@/components/common/Hint.vue";
import { Button } from "@/components/ui/button";
import { isCourseList } from "@/lib/courseView";
import { LayoutGrid, List } from "@lucide/vue";
</script>

<template>
	<Hint :text="$t(isCourseList ? 'card.showGrid' : 'card.showList')">
		<Button
			variant="outline"
			size="icon"
			:aria-label="$t(isCourseList ? 'card.showGrid' : 'card.showList')"
			@click="isCourseList = !isCourseList"
		>
			<LayoutGrid v-if="isCourseList" />
			<List v-else />
		</Button>
	</Hint>
</template>
