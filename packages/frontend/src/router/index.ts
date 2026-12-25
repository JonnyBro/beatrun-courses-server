import { getMe } from "@/api";
import { ME_QUERY_KEY } from "@/composables/useAuth";
import { SITE_NAME } from "@/composables/usePageTitle";
import { i18n } from "@/i18n";
import { queryClient } from "@/plugins/query";
import { watch } from "vue";
import { createRouter, createWebHistory } from "vue-router";

declare module "vue-router" {
	interface RouteMeta {
		/** i18n key of the page title */
		title?: string;
		/** The view sets the title itself with usePageTitle */
		ownTitle?: boolean;
		requiresAdmin?: boolean;
		section?: string;
	}
}

const router = createRouter({
	history: createWebHistory(import.meta.env.BASE_URL),
	scrollBehavior: (to, from, saved) => {
		if (saved) return saved;
		if (to.hash) return { el: to.hash, behavior: "smooth", top: 80 };
		// Changing filters/pages shouldn't jump to the top
		if (to.path === from.path) return false;
		return { top: 0 };
	},
	routes: [
		{
			path: "/",
			name: "home",
			component: () => import("@/views/HomeView.vue"),
		},
		{
			path: "/course/:code",
			name: "course",
			component: () => import("@/views/CourseView.vue"),
			meta: { section: "home", ownTitle: true },
		},
		{
			path: "/leaderboard",
			name: "leaderboard",
			component: () => import("@/views/LeaderboardView.vue"),
			meta: { title: "header.leaderboard" },
		},
		{
			path: "/user/:steamId",
			name: "user",
			component: () => import("@/views/ProfileView.vue"),
			meta: { ownTitle: true },
		},
		{
			// Short link used by the game and the old site
			path: "/profile",
			name: "me",
			component: () => import("@/views/MeView.vue"),
			meta: { title: "userMenu.profile" },
		},
		{
			// Opened by the game to sign it in
			path: "/link",
			name: "link",
			component: () => import("@/views/LinkView.vue"),
			meta: { title: "link.title" },
		},
		{
			path: "/admin",
			name: "admin",
			component: () => import("@/views/AdminView.vue"),
			meta: { title: "header.admin", requiresAdmin: true },
		},
		{
			path: "/:pathMatch(.*)*",
			name: "not-found",
			component: () => import("@/views/NotFoundView.vue"),
			meta: { title: "notFound.text" },
		},
	],
});

router.beforeEach(async to => {
	if (!to.meta.requiresAdmin) return;

	const me = await queryClient
		.fetchQuery({ queryKey: ME_QUERY_KEY, queryFn: getMe, staleTime: 60_000 })
		.catch(() => null);
	if (!me?.admin) return { name: "not-found", params: { pathMatch: to.path.slice(1).split("/") } };
});

const updateTitle = () => {
	const { title, ownTitle } = router.currentRoute.value.meta;
	if (ownTitle) return;

	document.title = title ? `${i18n.global.t(title)} | ${SITE_NAME}` : SITE_NAME;
};

router.afterEach(updateTitle);
watch(i18n.global.locale, updateTitle);

export default router;
