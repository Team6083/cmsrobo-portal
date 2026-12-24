import { useTranslation } from "react-i18next";

import { ManageGate } from "../admin/ManageGate";
import { NewsEditor } from "../admin/NewsEditor";

/** Managing the news; admins and news editors (ADMIN_ROLES or NEWS_ROLES on the API). */
export default function News() {
  const { t } = useTranslation();
  return (
    <ManageGate
      allowed={(me) => me.canEditNews}
      signInDescription={t("admin.news.signInDescription")}
      noAccess={t("admin.news.noAccess")}
    >
      <NewsEditor />
    </ManageGate>
  );
}
