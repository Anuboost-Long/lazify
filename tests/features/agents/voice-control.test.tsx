// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { AssistantVoice } from "@/features/agents/components/assistant/AssistantVoice";
import type { VoiceState } from "@/features/agents/hooks/use-voice-input";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";

vi.mock("@chain/sdk", () => ({ desktop: {} }));

type Failure = Extract<VoiceState, { phase: "failed" }>["failure"];

const text = (key: string, values?: Record<string, string>) => i18n.t(key, values);
const { Agents } = translation;

beforeAll(() => {
	HTMLElement.prototype.setPointerCapture ??= () => {};
});
afterEach(cleanup);

function renderVoice(state: VoiceState) {
	const actions = { press: vi.fn(), release: vi.fn(), confirm: vi.fn(), discard: vi.fn() };
	render(<AssistantVoice state={state} {...actions} />);
	return actions;
}

it("idle shows an enabled Record control and no detail", () => {
	renderVoice({ phase: "idle" });
	const control = screen.getByRole("button", { name: text(Agents.VoiceRecord) });
	expect((control as HTMLButtonElement).disabled).toBe(false);
	expect(control.getAttribute("aria-pressed")).toBe("false");
	expect(screen.queryByRole("textbox")).toBeNull();
	expect(screen.queryByRole("alert")).toBeNull();
});

it("pointer down presses and pointer up releases", () => {
	const { press, release } = renderVoice({ phase: "idle" });
	const control = screen.getByRole("button", { name: text(Agents.VoiceRecord) });
	fireEvent.pointerDown(control);
	expect(press).toHaveBeenCalledTimes(1);
	expect(release).not.toHaveBeenCalled();
	fireEvent.pointerUp(control);
	expect(release).toHaveBeenCalledTimes(1);
});

it.each([" ", "Enter"])("holding %j on the control presses once and releases on key up", async (key) => {
	const { press, release } = renderVoice({ phase: "idle" });
	const control = screen.getByRole("button", { name: text(Agents.VoiceRecord) });
	control.focus();
	fireEvent.keyDown(control, { key });
	fireEvent.keyDown(control, { key, repeat: true });
	fireEvent.keyDown(control, { key, repeat: true });
	expect(press).toHaveBeenCalledTimes(1);
	expect(release).not.toHaveBeenCalled();
	fireEvent.keyUp(control, { key });
	expect(release).toHaveBeenCalledTimes(1);
});

it("other keys neither press nor release", () => {
	const { press, release } = renderVoice({ phase: "idle" });
	const control = screen.getByRole("button", { name: text(Agents.VoiceRecord) });
	fireEvent.keyDown(control, { key: "a" });
	fireEvent.keyUp(control, { key: "a" });
	expect(press).not.toHaveBeenCalled();
	expect(release).not.toHaveBeenCalled();
});

it("recording shows the label with elapsed time and stays releasable", () => {
	const { release } = renderVoice({ phase: "recording", elapsedMs: 65_400 });
	const control = screen.getByRole("button", { name: /Recording/ });
	expect(control.textContent).toContain(text(Agents.VoiceRecording));
	expect(control.textContent).toContain("1:05");
	expect((control as HTMLButtonElement).disabled).toBe(false);
	expect(control.getAttribute("aria-pressed")).toBe("true");
	fireEvent.pointerUp(control);
	expect(release).toHaveBeenCalledTimes(1);
});

it("elapsed time starts at 0:00", () => {
	renderVoice({ phase: "recording", elapsedMs: 0 });
	expect(screen.getByRole("button").textContent).toContain("0:00");
});

it("transcribing disables the control and names the reason in its label", () => {
	renderVoice({ phase: "transcribing" });
	const control = screen.getByRole("button", { name: text(Agents.VoiceTranscribing) });
	expect((control as HTMLButtonElement).disabled).toBe(true);
});

it("review shows the transcript in an editable, labelled field and sends nothing yet", () => {
	const { confirm, discard } = renderVoice({ phase: "review", text: "open the settings page" });
	const field = screen.getByRole("textbox", { name: text(Agents.VoiceReviewLabel) });
	expect((field as HTMLTextAreaElement).value).toBe("open the settings page");
	expect((field as HTMLButtonElement).disabled).toBe(false);
	expect(field.hasAttribute("readonly")).toBe(false);
	expect(document.activeElement).toBe(field);
	expect((screen.getByRole("button", { name: text(Agents.VoiceSend) }) as HTMLButtonElement).disabled).toBe(false);
	expect((screen.getByRole("button", { name: text(Agents.VoiceDiscard) }) as HTMLButtonElement).disabled).toBe(false);
	expect(confirm).not.toHaveBeenCalled();
	expect(discard).not.toHaveBeenCalled();
});

it("editing the transcript sends nothing until Send", async () => {
	const user = userEvent.setup();
	const { confirm } = renderVoice({ phase: "review", text: "hello" });
	const field = screen.getByRole("textbox");
	await user.type(field, " world");
	expect((field as HTMLTextAreaElement).value).toBe("hello world");
	expect(confirm).not.toHaveBeenCalled();
});

it("Enter sends the edited text", async () => {
	const user = userEvent.setup();
	const { confirm, discard } = renderVoice({ phase: "review", text: "hello" });
	await user.type(screen.getByRole("textbox"), " world{Enter}");
	expect(confirm).toHaveBeenCalledTimes(1);
	expect(confirm).toHaveBeenCalledWith("hello world");
	expect(discard).not.toHaveBeenCalled();
});

it("Shift+Enter adds a line instead of sending", async () => {
	const user = userEvent.setup();
	const { confirm } = renderVoice({ phase: "review", text: "one" });
	const field = screen.getByRole("textbox");
	await user.type(field, "{Shift>}{Enter}{/Shift}two");
	expect(confirm).not.toHaveBeenCalled();
	expect((field as HTMLTextAreaElement).value).toBe("one\ntwo");
});

it("the Send button sends the edited text", async () => {
	const user = userEvent.setup();
	const { confirm } = renderVoice({ phase: "review", text: "hello" });
	await user.type(screen.getByRole("textbox"), "!");
	await user.click(screen.getByRole("button", { name: text(Agents.VoiceSend) }));
	expect(confirm).toHaveBeenCalledTimes(1);
	expect(confirm).toHaveBeenCalledWith("hello!");
});

it("Escape discards without sending", async () => {
	const user = userEvent.setup();
	const { confirm, discard } = renderVoice({ phase: "review", text: "hello" });
	await user.type(screen.getByRole("textbox"), "{Escape}");
	expect(discard).toHaveBeenCalledTimes(1);
	expect(confirm).not.toHaveBeenCalled();
});

it("the Discard button discards without sending", async () => {
	const user = userEvent.setup();
	const { confirm, discard } = renderVoice({ phase: "review", text: "hello" });
	await user.click(screen.getByRole("button", { name: text(Agents.VoiceDiscard) }));
	expect(discard).toHaveBeenCalledTimes(1);
	expect(confirm).not.toHaveBeenCalled();
});

it("an emptied transcript cannot be sent", async () => {
	const user = userEvent.setup();
	const { confirm } = renderVoice({ phase: "review", text: "hi" });
	await user.clear(screen.getByRole("textbox"));
	expect((screen.getByRole("button", { name: text(Agents.VoiceSend) }) as HTMLButtonElement).disabled).toBe(true);
	await user.type(screen.getByRole("textbox"), "{Enter}");
	expect(confirm).not.toHaveBeenCalled();
});

it("the control is disabled during review", () => {
	renderVoice({ phase: "review", text: "hello" });
	expect((screen.getByRole("button", { name: text(Agents.VoiceRecord) }) as HTMLButtonElement).disabled).toBe(true);
});

it("sent shows a confirmation and Dismiss discards", async () => {
	const user = userEvent.setup();
	const { discard } = renderVoice({ phase: "sent" });
	expect(screen.queryByText(text(Agents.VoiceSent))).not.toBeNull();
	await user.click(screen.getByRole("button", { name: text(Agents.VoiceDismiss) }));
	expect(discard).toHaveBeenCalledTimes(1);
});

const failures: Array<[string, Failure, string]> = [
	["microphone-refused", { kind: "microphone-refused" }, text(Agents.VoiceErrorMicRefused)],
	[
		"speech-refused (speech recognition)",
		{ kind: "speech-refused", setting: "speech-recognition" },
		text(Agents.VoiceErrorSpeechRecognition),
	],
	["speech-refused (dictation)", { kind: "speech-refused", setting: "dictation" }, text(Agents.VoiceErrorDictation)],
	[
		"locale-unsupported",
		{ kind: "locale-unsupported", locale: "km-KH" },
		text(Agents.VoiceErrorLocale, { locale: "km-KH" }),
	],
	["model-download", { kind: "model-download" }, text(Agents.VoiceErrorModelDownload)],
	["busy", { kind: "busy" }, text(Agents.VoiceErrorBusy)],
	["no-input-device", { kind: "no-input-device" }, text(Agents.VoiceErrorNoInput)],
	["failed", { kind: "failed" }, text(Agents.VoiceErrorFailed)],
	["nothing-heard", { kind: "nothing-heard" }, text(Agents.VoiceErrorNothingHeard)],
	["assistant-missing", { kind: "assistant-missing" }, text(Agents.VoiceErrorAssistantMissing)],
];

it("every failure kind has its own message", () => {
	expect(new Set(failures.map(([, , message]) => message)).size).toBe(failures.length);
});

it("the locale message names the locale", () => {
	expect(text(Agents.VoiceErrorLocale, { locale: "km-KH" })).toContain("km-KH");
});

it.each(failures)("%s renders its own message and Dismiss discards", async (_name, failure, message) => {
	const user = userEvent.setup();
	const { discard, confirm } = renderVoice({ phase: "failed", failure });
	expect(screen.getByRole("alert").textContent).toContain(message);
	expect(screen.queryByRole("textbox")).toBeNull();
	await user.click(screen.getByRole("button", { name: text(Agents.VoiceDismiss) }));
	expect(discard).toHaveBeenCalledTimes(1);
	expect(confirm).not.toHaveBeenCalled();
});

it("a failure disables the control until it is dismissed", () => {
	renderVoice({ phase: "failed", failure: { kind: "busy" } });
	expect((screen.getByRole("button", { name: text(Agents.VoiceRecord) }) as HTMLButtonElement).disabled).toBe(true);
});
