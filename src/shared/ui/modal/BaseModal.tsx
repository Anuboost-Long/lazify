import clsx from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import { useDialogFocus } from "./use-dialog-focus";
import { useEscapeLayer } from "./use-escape-layer";

let openDialogs = 0;
let overflowBefore = "";

interface BaseModalProps {
	open: boolean;
	children: ReactNode;
	cancellable?: boolean;
	onClose?: () => void;
	contentClassName?: string;
	overlayClassName?: string;
	itemAlignment?: "flex-start" | "center" | "flex-end";
	justifyAlignment?: "flex-start" | "center" | "flex-end";
}

export function BaseModal({
	open,
	children,
	cancellable = true,
	onClose,
	contentClassName,
	overlayClassName,
	itemAlignment = "center",
	justifyAlignment = "center",
}: BaseModalProps) {
	const { t } = useTranslation();
	const [mounted, setMounted] = useState(false);
	const [shown, setShown] = useState(false);
	const dialog = useRef<HTMLDivElement>(null);
	useDialogFocus(open, dialog, mounted);
	useEscapeLayer(open, cancellable ? onClose : undefined);

	useEffect(() => {
		setMounted(true);
	}, []);

	useEffect(() => {
		if (!mounted || !open) {
			setShown(false);
			return;
		}

		const frame = requestAnimationFrame(() => setShown(true));

		return () => cancelAnimationFrame(frame);
	}, [mounted, open]);

	useEffect(() => {
		if (!open) {
			return;
		}

		if (openDialogs === 0) {
			overflowBefore = document.body.style.overflow;
			document.body.style.overflow = "hidden";
		}
		openDialogs += 1;

		return () => {
			openDialogs -= 1;
			if (openDialogs === 0) document.body.style.overflow = overflowBefore;
		};
	}, [open]);

	if (!mounted) {
		return null;
	}

	return createPortal(
		<div
			ref={dialog}
			tabIndex={-1}
			className={clsx(
				"fixed inset-0 z-50 outline-hidden",
				open ? "pointer-events-auto" : "pointer-events-none",
				overlayClassName,
			)}
			aria-hidden={!open}
			{...(!open && { inert: true })}
		>
			{cancellable ? (
				<button
					type="button"
					aria-label={t(translation.GlobalTerm.CloseModal)}
					onClick={onClose}
					className={clsx(
						"absolute inset-0 h-full w-full bg-black/45 motion-safe:transition-opacity motion-safe:duration-150 ease-out",
						shown ? "opacity-100" : "opacity-0",
					)}
				/>
			) : (
				<div
					className={clsx(
						"absolute inset-0 bg-black/45 motion-safe:transition-opacity motion-safe:duration-150 ease-out",
						shown ? "opacity-100" : "opacity-0",
					)}
				/>
			)}

			<div
				className={clsx("relative flex h-full w-full", contentClassName)}
				style={{ alignItems: itemAlignment, justifyContent: justifyAlignment }}
			>
				<div
					className={clsx(
						"min-w-0 max-w-full motion-safe:transition-opacity motion-safe:duration-150 ease-out",
						shown ? "opacity-100" : "opacity-0",
					)}
				>
					{children}
				</div>
			</div>
		</div>,
		document.body,
	);
}
