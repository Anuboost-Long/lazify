import { desktop } from "@chain/sdk";

export async function notifyWhenAway(body: string) {
	if (await desktop.attention.isFocused()) return;

	await desktop.attention.notify({ id: "assistant-say", title: "Assistant", body });
	await desktop.attention.requestAttention();
}
