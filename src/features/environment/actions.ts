import { errorMessage } from "@/platform/error-message";

export async function runAction(action: () => Promise<{ success: boolean; output: string }>) {
	try {
		return await action();
	} catch (error) {
		return { success: false, output: errorMessage(error) };
	}
}
