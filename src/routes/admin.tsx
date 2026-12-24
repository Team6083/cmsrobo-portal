import { Stack } from "@chakra-ui/react";
import { TitleBar } from "@team6083/ui";
import { useTranslation } from "react-i18next";

import { ManageGate } from "../admin/ManageGate";
import { ServicesEditor } from "../admin/ServicesEditor";

/** Managing the home page's services and categories; admins only (ADMIN_ROLES on the API). */
export default function Admin() {
  const { t } = useTranslation();
  return (
    <ManageGate
      allowed={(me) => me.isAdmin}
      signInDescription={t("admin.signInDescription")}
      noAccess={t("admin.noAccess")}
    >
      <Stack gap="6">
        <TitleBar level={1} title={t("admin.title")} description={t("admin.description")} />
        <ServicesEditor />
      </Stack>
    </ManageGate>
  );
}
