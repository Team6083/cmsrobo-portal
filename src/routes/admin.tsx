import { Button, Center, Spinner, Stack, Tabs } from "@chakra-ui/react";
import {
  NoAccessPage,
  StatusPage,
  TitleBar,
  useApiErrorMessage,
} from "@team6083/ui";
import { useAuth } from "react-oidc-context";
import { useTranslation } from "react-i18next";
import {
  LuLayoutGrid,
  LuLogIn,
  LuMegaphone,
  LuTriangleAlert,
} from "react-icons/lu";

import { NewsEditor } from "../admin/NewsEditor";
import { ServicesEditor } from "../admin/ServicesEditor";
import { useSignIn, useSignOut } from "../auth";
import { useMe } from "../integrations/content";

/** Managing the home page's services and news; admins only (ADMIN_ROLES on the API). */
export default function Admin() {
  const { t } = useTranslation();
  const auth = useAuth();
  const signIn = useSignIn();
  const signOut = useSignOut();
  const me = useMe();
  const errorMessage = useApiErrorMessage();

  if (!auth.user) {
    return (
      <StatusPage
        icon={<LuLogIn />}
        title={t("admin.signInTitle")}
        description={t("admin.signInDescription")}
        actions={<Button onClick={signIn}>{t("admin.signIn")}</Button>}
      />
    );
  }
  if (me.isPending) {
    return (
      <Center minH="40vh">
        <Spinner color="fg.muted" />
      </Center>
    );
  }
  if (me.isError) {
    return (
      <StatusPage
        icon={<LuTriangleAlert />}
        title={t("admin.loadFailed")}
        description={errorMessage(me.error)}
      />
    );
  }
  if (!me.data.isAdmin) {
    return (
      <NoAccessPage
        description={t("admin.noAccess")}
        actions={
          <Button variant="outline" onClick={() => void signOut()}>
            {t("admin.switchAccount")}
          </Button>
        }
      />
    );
  }

  return (
    <Stack gap="6">
      <TitleBar
        level={1}
        title={t("admin.title")}
        description={t("admin.description")}
      />
      <Tabs.Root
        defaultValue="services"
        lazyMount
        unmountOnExit={false}
        variant="line"
      >
        <Tabs.List>
          <Tabs.Trigger value="services">
            <LuLayoutGrid /> {t("admin.tabs.services")}
          </Tabs.Trigger>
          <Tabs.Trigger value="news">
            <LuMegaphone /> {t("admin.tabs.news")}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="services" pt="6">
          <ServicesEditor />
        </Tabs.Content>
        <Tabs.Content value="news" pt="6">
          <NewsEditor />
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}
