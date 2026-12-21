import { useTranslation } from "react-i18next";

import cs from "./infra.module.css";

/**
 * Aevora brand card shown on Home and Information.
 * The local build has no upstream account, cloud backup or store connectivity.
 */
export function SessionView() {
  const { t } = useTranslation();

  return (
    <div className={cs.loginCard}>
      <img src="./logo.svg" className={cs.logo} alt="Aevora" />
      <h3 className={cs.loginTitle}>Aevora</h3>
      <p className={cs.brandTagline}>{t("aevora.tagline")}</p>
      <p className={cs.brandNote}>{t("aevora.about")}</p>
      <p className={cs.brandNote}>{t("aevora.upstream_notice")}</p>
      <p className={cs.brandNote}>{t("aevora.local_build")}</p>
    </div>
  );
}
