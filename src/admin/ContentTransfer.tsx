import { Alert, Button, Checkbox, CloseButton, Dialog, List, Portal, Stack, Text } from "@chakra-ui/react";
import { isApiError, toaster, useApiErrorMessage } from "@team6083/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuDownload, LuUpload } from "react-icons/lu";

import type { AdminNews, AdminServices, NewsInput, ServicesDocument } from "../content-schema";
import { useTokenSource, type TokenSource } from "../integrations/api";
import { adminApi, contentChanged } from "../integrations/content";
import { contentFile, contentFileName, newNews, readContentFile, type ContentImport } from "./transfer";

/** Every news item, following the pages to the end. */
async function allNews(tokens: TokenSource): Promise<AdminNews[]> {
  const items: AdminNews[] = [];
  let cursor: string | null = null;
  do {
    const page = await adminApi.news(tokens, cursor);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

type Pending = { content: ContentImport; news: NewsInput[]; skipped: number };

/**
 * The API lets each person write 10 times a minute and says to retry after
 * 60 seconds (worker/rate-limit.ts); an import waits that out between items.
 */
export const RATE_LIMIT_WAIT_MS = 61_000;
const MAX_WAITS = 10;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Export the saved content as JSON, and import a file: its categories and
 * services replace the editor's as unsaved changes, its news is added.
 */
export function ContentTransfer({
  saved,
  hasUnsaved,
  onImportServices,
}: {
  saved: AdminServices;
  /** The editor has changes not saved yet: an import would replace them. */
  hasUnsaved: boolean;
  onImportServices: (doc: ServicesDocument) => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokenSource();
  const queryClient = useQueryClient();
  const errorMessage = useApiErrorMessage();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"export" | "read" | "import" | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [replaceServices, setReplaceServices] = useState(true);
  const [addNews, setAddNews] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);

  const exportFile = async () => {
    setBusy("export");
    try {
      const file = contentFile(saved, await allNews(tokens));
      const url = URL.createObjectURL(
        new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = contentFileName();
      link.click();
      // Revoked at once, Firefox and Safari may cancel the download.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      toaster.error({ title: t("admin.transfer.exportFailed"), description: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  const readFile = async (file: File) => {
    setBusy("read");
    try {
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        setPending({
          content: { news: [], problems: [{ field: "", code: "invalid", message: t("admin.transfer.invalidJson") }] },
          news: [],
          skipped: 0,
        });
        return;
      }
      const content = readContentFile(raw);
      const fresh = content.news.length > 0 ? newNews(await allNews(tokens), content.news) : [];
      setReplaceServices(content.services !== undefined);
      setAddNews(fresh.length > 0);
      setPending({ content, news: fresh, skipped: content.news.length - fresh.length });
    } catch (error) {
      toaster.error({ title: t("admin.loadFailed"), description: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!pending) return;
    const { content, news } = pending;
    if (replaceServices && content.services) {
      onImportServices(content.services);
      toaster.info({ title: t("admin.transfer.loaded") });
    }
    if (addNews && news.length > 0) {
      setBusy("import");
      let added = 0;
      try {
        let waits = 0;
        for (const item of news) {
          for (;;) {
            try {
              setProgress(t("admin.transfer.adding", { done: added, total: news.length }));
              await adminApi.createNews(tokens, item);
              break;
            } catch (error) {
              // Over the write limit: wait a minute and go on, not give up.
              if (!isApiError(error, "rate_limited") || waits >= MAX_WAITS) throw error;
              waits += 1;
              setProgress(t("admin.transfer.waiting", { done: added, total: news.length }));
              await sleep(RATE_LIMIT_WAIT_MS);
            }
          }
          added += 1;
        }
        toaster.success({ title: t("admin.transfer.newsAdded", { count: added }) });
      } catch (error) {
        toaster.error({
          title: t("admin.transfer.newsFailed", { count: added }),
          description: errorMessage(error),
        });
      } finally {
        setBusy(null);
        setProgress(null);
        void queryClient.invalidateQueries({ queryKey: ["admin", "news"] });
        contentChanged();
        void queryClient.invalidateQueries({ queryKey: ["content"] });
      }
    }
    setPending(null);
  };

  const problems = pending?.content.problems ?? [];
  const doc = pending?.content.services;
  const renamedIcons = pending?.content.renamedIcons ?? [];

  return (
    <>
      <Button size="sm" variant="ghost" loading={busy === "export"} onClick={() => void exportFile()}>
        <LuDownload /> {t("admin.transfer.export")}
      </Button>
      <Button size="sm" variant="ghost" loading={busy === "read"} onClick={() => fileInput.current?.click()}>
        <LuUpload /> {t("admin.transfer.import")}
      </Button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        aria-label={t("admin.transfer.import")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readFile(file);
        }}
      />

      <Dialog.Root open={pending !== null} onOpenChange={(event) => !event.open && busy !== "import" && setPending(null)}>
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <Dialog.Header>
                <Dialog.Title>{t("admin.transfer.title")}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                {problems.length > 0 ? (
                  <Alert.Root status="error">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>{t("admin.transfer.invalid")}</Alert.Title>
                      <Alert.Description>
                        <List.Root ps="4" mt="1" textStyle="sm">
                          {problems.slice(0, 8).map((problem, i) => (
                            <List.Item key={i}>
                              {problem.field ? <code>{problem.field}</code> : null}
                              {problem.field ? ": " : ""}
                              {problem.message}
                            </List.Item>
                          ))}
                        </List.Root>
                        {problems.length > 8 && (
                          <Text textStyle="sm" mt="1">
                            {t("admin.transfer.more", { count: problems.length - 8 })}
                          </Text>
                        )}
                      </Alert.Description>
                    </Alert.Content>
                  </Alert.Root>
                ) : (
                  <Stack gap="4">
                    {doc && (
                      <Checkbox.Root
                        checked={replaceServices}
                        onCheckedChange={(event) => setReplaceServices(event.checked === true)}
                        alignItems="start"
                      >
                        <Checkbox.HiddenInput />
                        <Checkbox.Control mt="0.5" />
                        <Stack gap="0">
                          <Checkbox.Label>
                            {t("admin.transfer.replaceServices", {
                              categories: doc.categories.length,
                              services: doc.services.length,
                            })}
                          </Checkbox.Label>
                          <Text textStyle="sm" color="fg.muted">
                            {t("admin.transfer.replaceHelp")}
                          </Text>
                        </Stack>
                      </Checkbox.Root>
                    )}
                    {doc && replaceServices && renamedIcons.length > 0 && (
                      <Alert.Root status="info" size="sm">
                        <Alert.Indicator />
                        <Alert.Content>
                          <Alert.Title>{t("admin.transfer.renamedIcons")}</Alert.Title>
                          <Alert.Description>
                            {renamedIcons.map(({ from, to }) => `${from} → ${to}`).join(", ")}
                          </Alert.Description>
                        </Alert.Content>
                      </Alert.Root>
                    )}
                    {doc && replaceServices && hasUnsaved && (
                      <Alert.Root status="warning" size="sm">
                        <Alert.Indicator />
                        <Alert.Title>{t("admin.transfer.replacesUnsaved")}</Alert.Title>
                      </Alert.Root>
                    )}
                    {pending && pending.content.news.length > 0 && (
                      <Checkbox.Root
                        checked={addNews}
                        disabled={pending.news.length === 0}
                        onCheckedChange={(event) => setAddNews(event.checked === true)}
                        alignItems="start"
                      >
                        <Checkbox.HiddenInput />
                        <Checkbox.Control mt="0.5" />
                        <Stack gap="0">
                          <Checkbox.Label>
                            {pending.news.length > 0
                              ? t("admin.transfer.addNews", { count: pending.news.length })
                              : t("admin.transfer.noNewNews")}
                          </Checkbox.Label>
                          <Text textStyle="sm" color="fg.muted">
                            {pending.skipped > 0
                              ? `${t("admin.transfer.newsHelp")} ${t("admin.transfer.skipNews", { count: pending.skipped })}`
                              : t("admin.transfer.newsHelp")}
                          </Text>
                        </Stack>
                      </Checkbox.Root>
                    )}
                    {progress && (
                      <Text textStyle="sm" color="fg.muted" role="status">
                        {progress}
                      </Text>
                    )}
                  </Stack>
                )}
              </Dialog.Body>
              <Dialog.Footer>
                <Button variant="ghost" onClick={() => setPending(null)}>
                  {problems.length > 0 ? t("admin.done") : t("admin.cancel")}
                </Button>
                {problems.length === 0 && (
                  <Button
                    colorPalette="brand"
                    loading={busy === "import"}
                    disabled={!(replaceServices && doc) && !(addNews && (pending?.news.length ?? 0) > 0)}
                    onClick={() => void confirm()}
                  >
                    {t("admin.transfer.confirm")}
                  </Button>
                )}
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </>
  );
}
