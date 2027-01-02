import { useStorage } from "@vueuse/core";
import { computed } from "vue";

const view = useStorage<"grid" | "list">("br-course-view", "grid");

export const isCourseList = computed({
	get: () => view.value === "list",
	set: list => (view.value = list ? "list" : "grid"),
});

export const courseGridClass = computed(() =>
	isCourseList.value
		? "grid grid-cols-1 gap-4 xl:grid-cols-2"
		: "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
);
