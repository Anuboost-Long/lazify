import { useTranslation } from "react-i18next";

import { normalizeLanguage } from "@/i18n/i18n";

const labels = {
	en: { failed: "That didn't work" },
	cn: { failed: "操作未成功" },
	kh: { failed: "មិនបានសម្រេច" },
};

export const useLabels = () => labels[normalizeLanguage(useTranslation().i18n.language)];
