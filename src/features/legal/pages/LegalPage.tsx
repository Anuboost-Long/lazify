import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useParams } from "react-router-dom";

import { appRoute } from "@/app/app-routes";
import { translation } from "@/i18n/translation";
import { BackButton } from "@/shared/ui/BackButton";

import { LegalDocumentView } from "../components/LegalDocumentView";
import { getLegalDocument } from "../content";

export function LegalPage() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { doc } = useParams<{ doc: string }>();
	const legalDocument = getLegalDocument(doc);

	// Unknown slug: nothing to show, so fall back to where the links live.
	if (!legalDocument) {
		return <Navigate to={appRoute.settings} replace />;
	}

	return (
		<div className="@container mx-auto w-full max-w-4xl">
			<div className="mx-auto mb-3 max-w-[40rem] @3xl:max-w-none">
				<BackButton
					className="min-h-8 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent pointer-coarse:min-h-11 motion-reduce:[&_svg]:translate-x-0! motion-reduce:[&_svg]:transition-none"
					label={t(translation.GlobalTerm.Back)}
					onClick={() => navigate(appRoute.settings)}
				/>
			</div>

			<LegalDocumentView doc={legalDocument} />
		</div>
	);
}
