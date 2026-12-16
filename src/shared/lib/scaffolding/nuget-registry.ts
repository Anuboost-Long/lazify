import { getJson } from "@/platform/http";
import type { PackageOption } from "@/shared/types/lazify";

const HEADERS = { Accept: "application/json", "User-Agent": "lazify/0.1.0" };
const SEARCH_URL = "https://azuresearch-usnc.nuget.org/query";

interface NugetSearchResponse {
	data: Array<{ id: string; version: string; description?: string; tags?: string[]; authors?: string[] }>;
}

export async function searchNugetPackages(query: string): Promise<PackageOption[]> {
	const text = query.trim();

	if (text.length < 2) return [];

	const url = `${SEARCH_URL}?q=${encodeURIComponent(text)}&take=10`;
	const response = await getJson(url, HEADERS, 8000).catch(() => null);

	if (!response?.ok) {
		throw new Error("Unable to reach NuGet right now. Check your internet connection or proxy configuration.");
	}

	return (response.data as NugetSearchResponse).data.map((entry) => ({
		name: entry.id,
		version: entry.version,
		description: entry.description ?? "",
		keywords: entry.tags ?? [],
		publisher: entry.authors?.join(", ") || null,
	}));
}
