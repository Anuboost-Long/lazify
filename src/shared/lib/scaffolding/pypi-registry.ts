import { getJson } from "@/platform/http";
import type { PackageOption } from "@/shared/types/lazify";

const HEADERS = { Accept: "application/json", "User-Agent": "lazify/0.1.0" };
const PACKAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

interface PypiPackageResponse {
	info: { name: string; version: string; summary?: string; author?: string };
}

/** PyPI has no search API, so a query matches only a package of exactly that name. */
export async function searchPypiPackages(query: string): Promise<PackageOption[]> {
	const name = query.trim();

	if (!PACKAGE_NAME.test(name)) return [];

	const response = await getJson(`https://pypi.org/pypi/${name}/json`, HEADERS, 8000).catch(() => null);

	if (response?.status === 404) return [];

	if (!response?.ok) {
		throw new Error("Unable to reach PyPI right now. Check your internet connection or proxy configuration.");
	}

	const { info } = response.data as PypiPackageResponse;

	return [
		{
			name: info.name,
			version: info.version,
			description: info.summary ?? "",
			keywords: [],
			publisher: info.author || null,
		},
	];
}
