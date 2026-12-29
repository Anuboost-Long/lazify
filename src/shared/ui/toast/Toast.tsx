import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

const DISMISS_AFTER_MS = 4500;

type ToastVariant = "success" | "warning";

const variantStyles: Record<ToastVariant, { icon: string; bar: string }> = {
	success: {
		icon: "text-success",
		bar: "bg-success",
	},
	warning: {
		icon: "text-warning",
		bar: "bg-warning",
	},
};

interface ToastProps {
	title: string;
	message: string;
	variant?: ToastVariant;
	/** Makes the body clickable — used to send the user where the toast points. */
	onClick?: () => void;
	onClose: () => void;
}

export function Toast({ title, message, variant = "warning", onClick, onClose }: ToastProps) {
	const { t } = useTranslation();
	const [visible, setVisible] = useState(false);
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const latestClose = useRef(onClose);

	useEffect(() => {
		latestClose.current = onClose;
	});

	const dismiss = () => {
		setVisible(false);
		if (timerRef.current) clearTimeout(timerRef.current);
		timerRef.current = setTimeout(() => latestClose.current(), 300);
	};

	useEffect(() => {
		const enterFrame = requestAnimationFrame(() => setVisible(true));
		timerRef.current = setTimeout(dismiss, DISMISS_AFTER_MS);

		return () => {
			cancelAnimationFrame(enterFrame);
			if (timerRef.current) clearTimeout(timerRef.current);
		};
	}, []);

	const styles = variantStyles[variant];

	return createPortal(
		<div
			role="alert"
			aria-live="assertive"
			className={[
				"fixed right-5 top-5 z-100 w-[340px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-xl border border-border bg-soft shadow-lg",
				"motion-safe:transition-opacity motion-safe:duration-300 ease-out",
				visible ? "opacity-100" : "opacity-0",
			].join(" ")}
		>
			<div className={`flex items-start gap-3 px-4 py-4 ${onClick ? "cursor-pointer" : ""}`} onClick={onClick}>
				<span className={`mt-0.5 shrink-0 ${styles.icon}`}>
					<UiIcon name={variant === "success" ? "check-circle" : "warning-triangle"} className="h-4 w-4" />
				</span>

				<div className="min-w-0 flex-1 wrap-anywhere">
					<BodyText className="font-semibold">{title}</BodyText>
					<BodyText tone="muted" className="mt-0.5 leading-5">
						{message}
					</BodyText>
				</div>

				<button
					type="button"
					onClick={(event) => {
						// Dismissing must not also follow the toast to wherever it points.
						event.stopPropagation();
						dismiss();
					}}
					aria-label={t(translation.GlobalTerm.Dismiss)}
					className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md pointer-coarse:size-11 text-muted focus-visible:outline-2 focus-visible:outline-accent motion-safe:transition-colors hover:bg-border hover:text-text"
				>
					<UiIcon name="xmark" className="h-3.5 w-3.5" />
				</button>
			</div>

			<div className="h-0.5 w-full bg-border motion-reduce:hidden">
				<div
					className={`h-full origin-left ${styles.bar}`}
					style={{ animation: `toast-drain ${DISMISS_AFTER_MS}ms linear forwards` }}
				/>
			</div>
		</div>,
		document.body,
	);
}
