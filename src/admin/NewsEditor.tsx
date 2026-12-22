import {
  Alert,
  Badge,
  Button,
  Card,
  Center,
  HStack,
  Spinner,
  Stack,
  Text,
} from "@chakra-ui/react";
import {
  EmptyState,
  isApiError,
  TitleBar,
  toaster,
  useApiErrorMessage,
} from "@team6083/ui";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { LuMegaphone, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";

import {
  NewsInputSchema,
  type AdminNews,
  type FieldError,
  type NewsInput,
} from "../content-schema";
import { useTokenSource } from "../integrations/api";
import { adminApi, contentChanged } from "../integrations/content";
import { localize } from "../services";
import { LocalizedField, TextField, VisibilityFields } from "./fields";
import {
  formPath,
  newsFromForm,
  newsToForm,
  schemaResolver,
  type NewsForm,
} from "./forms";

const QUERY_KEY = ["admin", "news"];

/** Every news item, newest first; add, change or delete one at a time. */
export function NewsEditor() {
  const { t } = useTranslation();
  const tokens = useTokenSource();
  const errorMessage = useApiErrorMessage();
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const query = useInfiniteQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ pageParam, signal }) =>
      adminApi.news(tokens, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });

  if (query.isPending) {
    return (
      <Center py="10">
        <Spinner color="fg.muted" />
      </Center>
    );
  }
  if (query.isError) {
    return (
      <Alert.Root status="error">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t("admin.loadFailed")}</Alert.Title>
          <Alert.Description>{errorMessage(query.error)}</Alert.Description>
        </Alert.Content>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void query.refetch()}
        >
          {t("home.retry")}
        </Button>
      </Alert.Root>
    );
  }

  const items = query.data.pages.flatMap((page) => page.items);
  return (
    <Stack gap="3">
      <TitleBar
        level={2}
        title={t("admin.news.title")}
        description={t("admin.news.description")}
        end={
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditing("new")}
            disabled={editing === "new"}
          >
            <LuPlus /> {t("admin.news.add")}
          </Button>
        }
      />
      {editing === "new" && <NewsFormCard onDone={() => setEditing(null)} />}
      {items.length === 0 && editing !== "new" && (
        <EmptyState icon={<LuMegaphone />} title={t("admin.news.none")} />
      )}
      {items.map((item) =>
        editing === item.id ? (
          <NewsFormCard
            key={item.id}
            item={item}
            onDone={() => setEditing(null)}
          />
        ) : (
          <NewsRow
            key={item.id}
            item={item}
            onEdit={() => setEditing(item.id)}
          />
        ),
      )}
      {query.hasNextPage && (
        <Button
          variant="ghost"
          onClick={() => void query.fetchNextPage()}
          loading={query.isFetchingNextPage}
        >
          {t("admin.news.more")}
        </Button>
      )}
    </Stack>
  );
}

function NewsRow({ item, onEdit }: { item: AdminNews; onEdit: () => void }) {
  const { t, i18n } = useTranslation();
  const tokens = useTokenSource();
  const queryClient = useQueryClient();
  const errorMessage = useApiErrorMessage();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => adminApi.deleteNews(tokens, item.id, item.version),
    onSuccess: () => toaster.success({ title: t("admin.news.deleted") }),
    onError: (error) => {
      const conflict = isApiError(error, "version_conflict");
      toaster.error({
        title: conflict ? t("admin.conflict") : t("admin.saveFailed"),
        description: conflict
          ? t("admin.conflictDescription")
          : errorMessage(error),
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      contentChanged();
      void queryClient.invalidateQueries({ queryKey: ["content"] });
    },
  });

  return (
    <Card.Root size="sm">
      <Card.Body>
        <HStack justify="space-between" align="start" gap="3" wrap="wrap">
          <Stack gap="1" minW="0" flex="1">
            <HStack gap="2" wrap="wrap">
              <Text textStyle="sm" color="fg.muted">
                {item.date}
              </Text>
              <Badge variant="subtle">
                {t(`admin.visibility.${item.visibility}`)}
              </Badge>
            </HStack>
            <Text>{localize(item.text, i18n.language)}</Text>
          </Stack>
          {confirming ? (
            <HStack gap="2">
              <Button
                size="sm"
                colorPalette="red"
                loading={remove.isPending}
                onClick={() => remove.mutate()}
              >
                {t("admin.news.confirmDelete")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirming(false)}
              >
                {t("admin.cancel")}
              </Button>
            </HStack>
          ) : (
            <HStack gap="1">
              <Button size="sm" variant="ghost" onClick={onEdit}>
                <LuPencil /> {t("admin.edit")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                colorPalette="red"
                onClick={() => setConfirming(true)}
              >
                <LuTrash2 /> {t("admin.remove")}
              </Button>
            </HStack>
          )}
        </HStack>
      </Card.Body>
    </Card.Root>
  );
}

function NewsFormCard({
  item,
  onDone,
}: {
  item?: AdminNews;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokenSource();
  const queryClient = useQueryClient();
  const errorMessage = useApiErrorMessage();
  const form = useForm<NewsForm, unknown, NewsInput>({
    defaultValues: newsToForm(item),
    resolver: schemaResolver(newsFromForm, NewsInputSchema),
  });

  const save = useMutation({
    mutationFn: (input: NewsInput) =>
      item
        ? // Send every field, with null for the ones left empty, so they are removed.
          adminApi.updateNews(
            tokens,
            item.id,
            {
              ...input,
              url: input.url ?? null,
              audience: input.audience ?? null,
            },
            item.version,
          )
        : adminApi.createNews(tokens, input),
    onSuccess: () => {
      toaster.success({ title: t("admin.saved") });
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      contentChanged();
      void queryClient.invalidateQueries({ queryKey: ["content"] });
      onDone();
    },
    onError: (error) => {
      if (isApiError(error, "version_conflict")) {
        toaster.error({
          title: t("admin.conflict"),
          description: t("admin.conflictDescription"),
        });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
        onDone();
        return;
      }
      if (isApiError(error, "invalid_request")) {
        for (const field of (error.details.fields ?? []) as FieldError[]) {
          form.setError(formPath(field.field) as never, {
            type: field.code,
            message: field.message,
          });
        }
      }
      toaster.error({
        title: t("admin.saveFailed"),
        description: errorMessage(error),
      });
    },
  });

  return (
    <Card.Root size="sm" borderColor="colorPalette.solid" colorPalette="brand">
      <Card.Body>
        <FormProvider {...form}>
          <Stack asChild gap="3">
            <form
              noValidate
              onSubmit={form.handleSubmit((input) => save.mutate(input))}
            >
              <LocalizedField
                name="text"
                label={t("admin.news.text")}
                required
                multiline
              />
              <HStack gap="3" align="start" wrap="wrap">
                <TextField
                  name="date"
                  label={t("admin.news.date")}
                  type="date"
                  required
                />
                <TextField name="url" label={t("admin.news.url")} type="url" />
              </HStack>
              <VisibilityFields prefix="" />
              <HStack gap="3">
                <Button
                  type="submit"
                  colorPalette="brand"
                  loading={save.isPending}
                >
                  {item ? t("admin.save") : t("admin.news.publish")}
                </Button>
                <Button variant="ghost" onClick={onDone}>
                  {t("admin.cancel")}
                </Button>
              </HStack>
            </form>
          </Stack>
        </FormProvider>
      </Card.Body>
    </Card.Root>
  );
}
