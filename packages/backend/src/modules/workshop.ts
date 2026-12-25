interface WorkshopItem {
	preview: string | null;
	title: string | null;
}

const TTL = 24 * 60 * 60 * 1000; // 24 hours
const FAILURE_TTL = 10 * 60 * 1000; // 10 minutes

const cache = new Map<string, WorkshopItem & { expiresAt: number }>();

const fetchItems = async (ids: string[]) => {
	const body = new URLSearchParams({ itemcount: String(ids.length) });

	ids.forEach((id, i) => body.append(`publishedfileids[${i}]`, id));

	try {
		const res = await fetch("https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body,
			signal: AbortSignal.timeout(5000),
		});
		if (!res.ok) throw new Error(`Steam responded with ${res.status}`);

		const json = (await res.json()) as {
			response?: {
				publishedfiledetails?: Array<{ publishedfileid: string; preview_url?: string; title?: string }>;
			};
		};

		const details = new Map((json.response?.publishedfiledetails ?? []).map(d => [d.publishedfileid, d]));

		for (const id of ids) {
			const d = details.get(id);
			cache.set(id, {
				preview: d?.preview_url || null,
				title: d?.title || null,
				expiresAt: Date.now() + TTL,
			});
		}
	} catch (e) {
		console.error("[backend] Failed to fetch workshop items:", (e as Error).message);

		for (const id of ids) {
			if (!cache.has(id)) cache.set(id, { preview: null, title: null, expiresAt: Date.now() + FAILURE_TTL });
		}
	}
};

export const getWorkshopItems = async (ids: Array<string | null | undefined>) => {
	const now = Date.now();
	const unique = [...new Set(ids.filter((id): id is string => typeof id === "string" && /^\d+$/.test(id)))];
	const missing = unique.filter(id => !cache.has(id));
	const expired = unique.filter(id => (cache.get(id)?.expiresAt ?? now) < now);

	if (expired.length) {
		// Pushed forward before the request, so other visitors don't start it again and a failure is retried later
		for (const id of expired) cache.get(id)!.expiresAt = now + FAILURE_TTL;

		void fetchItems(expired);
	}

	if (missing.length) await fetchItems(missing);

	const result = new Map<string, WorkshopItem>();

	for (const id of unique) {
		const item = cache.get(id);
		if (item) result.set(id, { preview: item.preview, title: item.title });
	}

	return result;
};
