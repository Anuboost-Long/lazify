import { projectStackIconName } from "@/shared/lib/icon-map";
import type { ProjectStack } from "@/shared/types/lazify";
import DevIcon from "@/shared/ui/icons/DevIcon";
import UiIcon from "@/shared/ui/icons/UiIcon";

export function ProjectStackIcon({ stack }: Readonly<{ stack: ProjectStack }>) {
	const icon = stack && stack !== "unknown" && stack !== "chain" && projectStackIconName(stack);
	return (
		<span aria-hidden className="grid size-6 shrink-0 place-items-center text-xl">
			{icon ? <DevIcon name={icon} className="colored" /> : <UiIcon name="folder" className="size-5 text-muted" />}
		</span>
	);
}
