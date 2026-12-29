import { translation } from "@/i18n/translation";
import { pastDamage } from "@/shared/lib/api-studio/stored-file";
import { reportFailure } from "@/shared/ui/toast/failure-toast";

/** Reads what a project keeps, telling the user when it was damaged or can't be read. */
export async function readSaved<T>(read: () => Promise<T>): Promise<T> {
	try {
		return await pastDamage(read, () =>
			reportFailure(translation.GlobalTerm.DamagedFile, translation.GlobalTerm.DamagedFileDesc),
		);
	} catch (error) {
		reportFailure(translation.GlobalTerm.NotRead, translation.GlobalTerm.NotReadDesc);
		throw error;
	}
}
