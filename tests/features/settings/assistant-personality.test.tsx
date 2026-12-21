// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { assistantSettings, updateAssistantSettings } from "@/features/agents/lib/assistant/assistant-settings";
import { AssistantPersonalitySettings } from "@/features/settings/components/AssistantPersonalitySettings";

beforeEach(() => {
	localStorage.clear();
	updateAssistantSettings({ personality: "", callMe: "" });
});

afterEach(cleanup);

it("saves what the user types for how it talks and what it calls them", () => {
	render(<AssistantPersonalitySettings />);
	fireEvent.change(screen.getByLabelText(/What it calls you/), { target: { value: "bro" } });
	fireEvent.change(screen.getByLabelText(/How it talks/), { target: { value: "Relaxed and friendly" } });
	expect(assistantSettings()).toMatchObject({ callMe: "bro", personality: "Relaxed and friendly" });
});

it("shows the saved values and says they apply the next time the assistant starts", () => {
	updateAssistantSettings({ callMe: "Sam", personality: "Calm and dry" });
	render(<AssistantPersonalitySettings />);
	expect(screen.getByDisplayValue("Sam")).toBeTruthy();
	expect(screen.getByDisplayValue("Calm and dry")).toBeTruthy();
	expect(screen.getAllByText(/next time the assistant starts/).length).toBe(2);
});
