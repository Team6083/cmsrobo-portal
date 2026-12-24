import { Button, Center, Spinner } from "@chakra-ui/react";
import { NoAccessPage, StatusPage, useApiErrorMessage } from "@team6083/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuLogIn, LuTriangleAlert } from "react-icons/lu";
import { useAuth } from "react-oidc-context";

import type { Me } from "../content-schema";
import { useSignIn, useSignOut } from "../auth";
import { useMe } from "../integrations/content";

/**
 * Shows a management page to who may use it: asks to sign in, then checks
 * /me. Only a convenience: the API checks every request again.
 */
export function ManageGate({
  allowed,
  signInDescription,
  noAccess,
  children,
}: {
  allowed: (me: Me) => boolean;
  signInDescription: string;
  noAccess: string;
  children: ReactNode;
}) {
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
        description={signInDescription}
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
    return <StatusPage icon={<LuTriangleAlert />} title={t("admin.loadFailed")} description={errorMessage(me.error)} />;
  }
  if (!allowed(me.data)) {
    return (
      <NoAccessPage
        description={noAccess}
        actions={
          <Button variant="outline" onClick={() => void signOut()}>
            {t("admin.switchAccount")}
          </Button>
        }
      />
    );
  }
  return <>{children}</>;
}
