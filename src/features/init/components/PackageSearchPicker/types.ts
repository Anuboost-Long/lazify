import type { PackageOption } from "@/shared/types/lazify";

import type { Registry } from "./registries";

export interface PackageSearchPickerProps {
	value: string;
	selectedTemplateId: string;
	registry: Registry;
	busy: boolean;
	onChange: (value: string) => void;
}

export interface TemplatePackagePreview extends PackageOption {
	requestedVersion: string;
}
