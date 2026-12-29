import { afterEach, expect, it, vi } from "vitest";

import { readSaved } from "@/features/api-studio/hooks/read-saved";
import { translation } from "@/i18n/translation";
import { DamagedFileError } from "@/shared/lib/api-studio/stored-file";
import { dismissFailure, failureNotice } from "@/shared/ui/toast/failure-toast";

afterEach(dismissFailure);

it("tells the user a damaged file was kept, and goes on", async () => {
	const read = vi
		.fn()
		.mockRejectedValueOnce(new DamagedFileError("/a.json", "/a.damaged-1.json"))
		.mockResolvedValue(["fresh"]);

	expect(await readSaved(read)).toEqual(["fresh"]);
	expect(failureNotice()?.titleKey).toBe(translation.GlobalTerm.DamagedFile);
});

it("says changes won't be kept when the file can't be read", async () => {
	await expect(readSaved(() => Promise.reject(new Error("busy")))).rejects.toThrow("busy");
	expect(failureNotice()?.titleKey).toBe(translation.GlobalTerm.NotRead);
});
