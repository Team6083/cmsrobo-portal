import { Button, Spinner } from "@chakra-ui/react";
import { StatusPage } from "@team6083/ui";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";
import { LuLogIn } from "react-icons/lu";
import { useNavigate } from "react-router";

import { useSignIn } from "../auth";

/** Keycloak returns here; the auth provider finishes sign-in and navigates on. */
export default function AuthCallback() {
  const { t } = useTranslation();
  const auth = useAuth();
  const signIn = useSignIn();
  const navigate = useNavigate();

  // Opened directly, without a sign-in in progress.
  useEffect(() => {
    if (!auth.isLoading && !auth.error && !window.location.search.includes("code=")) {
      void navigate("/", { replace: true });
    }
  }, [auth.isLoading, auth.error, navigate]);

  if (auth.error) {
    return (
      <StatusPage
        icon={<LuLogIn />}
        title={t("auth.failedTitle")}
        description={t("auth.failedDescription")}
        actions={
          <Button onClick={() => void signIn()}>{t("auth.tryAgain")}</Button>
        }
      />
    );
  }

  return (
    <StatusPage icon={<Spinner />} title={t("auth.signingIn")} />
  );
}
