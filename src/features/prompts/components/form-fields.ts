import clsx from "clsx";

import { fieldChromeClassName } from "@/shared/ui/form/FormInput";

export const fieldBase = fieldChromeClassName("default", "md");

export const fieldTextarea = clsx(fieldBase, "min-h-26! resize-y leading-6");

export const fieldMono = clsx(fieldBase, "font-mono text-[12px]");
