// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { SettingRow } from "@/features/settings/components/SettingRow";
import { ToggleSwitch } from "@/features/settings/components/ToggleSwitch";

afterEach(cleanup);

it("names each switch after its own row", () => {
	render(
		<>
			<SettingRow label="Compact sidebar">
				<ToggleSwitch enabled onChange={vi.fn()} />
			</SettingRow>
			<SettingRow label="Show tooltips">
				<ToggleSwitch enabled={false} onChange={vi.fn()} />
			</SettingRow>
		</>,
	);

	expect(screen.getByRole("switch", { name: "Compact sidebar" }).getAttribute("aria-checked")).toBe("true");
	expect(screen.getByRole("switch", { name: "Show tooltips" }).getAttribute("aria-checked")).toBe("false");
});
