import { watchEffect } from "vue";

export const SITE_NAME = "Beatrun Courses";

/** For pages whose title depends on loaded data, their routes need `meta.ownTitle` */
export const usePageTitle = (title: () => string | undefined) =>
	watchEffect(() => {
		const text = title();
		document.title = text ? `${text} | ${SITE_NAME}` : SITE_NAME;
	});
