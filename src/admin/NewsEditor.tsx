import {
  Alert,
  Box,
  Button,
  Center,
  HStack,
  IconButton,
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
import { LuLink, LuMegaphone, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";

import {
  NewsInputSchema,
  type AdminNews,
  type FieldError,
  type NewsInput,
} from "../content-schema";
import { useTokenSource } from "../integrations/api";
import { adminApi, contentChanged } from "../integrations/content";
import { localize } from "../services";
import { EditDrawer, LocalizedField, TextField, VisibilityBadge, VisibilityFields } from "./fields";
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
          <Button size="sm" colorPalette="brand" onClick={() => setEditing("new")}>
            <LuPlus /> {t("admin.news.add")}
          </Button>
        }
      />
      {items.length === 0 ? (
        <EmptyState icon={<LuMegaphone />} title={t("admin.news.none")} />
      ) : (
        <Stack gap="1" p="1" rounded="lg" borderWidth="1px" borderColor="border.muted" bg="bg.subtle">
          {items.map((item) => (
            <NewsRow key={item.id} item={item} onEdit={() => setEditing(item.id)} />
          ))}
        </Stack>
      )}
      {editing !== null && (
        <NewsDrawer
          key={editing}
          item={editing === "new" ? undefined : items.find((item) => item.id === editing)}
          onDone={() => setEditing(null)}
        />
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
  const text = localize(item.text, i18n.language);
  return (
    <HStack
      gap="3"
      px="3"
      py="2"
      bg="bg"
      rounded="md"
      shadow="xs"
      cursor="pointer"
      borderWidth="1px"
      borderColor="transparent"
      _hover={{ borderColor: "border.emphasized" }}
      onClick={onEdit}
    >
      <Text textStyle="sm" color="fg.muted" flexShrink="0" fontVariantNumeric="tabular-nums">
        {item.date}
      </Text>
      <Text flex="1" minW="0" truncate>
        {text}
      </Text>
      {item.url && (
        <Box color="fg.muted" flexShrink="0" title={item.url}>
          <LuLink />
        </Box>
      )}
      <Box flexShrink="0">
        <VisibilityBadge
          visibility={item.visibility}
          roles={(item.audience?.roles ?? []).join("\n")}
          groups={(item.audience?.groups ?? []).join("\n")}
        />
      </Box>
      <IconButton
        size="xs"
        variant="ghost"
        aria-label={t("admin.news.edit", { text })}
        onClick={(event) => {
          event.stopPropagation();
          onEdit();
        }}
      >
        <LuPencil />
      </IconButton>
    </HStack>
  );
}

function NewsDrawer({ item, onDone }: { item?: AdminNews; onDone: () => void }) {
  const { t } = useTranslation();
  const tokens = useTokenSource();
  const queryClient = useQueryClient();
  const errorMessage = useApiErrorMessage();
  const form = useForm<NewsForm, unknown, NewsInput>({
    defaultValues: newsToForm(item),
    resolver: schemaResolver(newsFromForm, NewsInputSchema),
  });
  const changed = () => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    contentChanged();
    void queryClient.invalidateQueries({ queryKey: ["content"] });
  };
  const conflict = () => {
    toaster.error({ title: t("admin.conflict"), description: t("admin.conflictDescription") });
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    onDone();
  };

  const save = useMutation({
    mutationFn: (input: NewsInput) =>
      item
        ? // Send every field, with null for the ones left empty, so they are removed.
          adminApi.updateNews(
            tokens,
            item.id,
            { ...input, url: input.url ?? null, audience: input.audience ?? null },
            item.version,
          )
        : adminApi.createNews(tokens, input),
    onSuccess: () => {
      toaster.success({ title: t("admin.saved") });
      changed();
      onDone();
    },
    onError: (error) => {
      if (isApiError(error, "version_conflict")) return conflict();
      if (isApiError(error, "invalid_request")) {
        for (const field of (error.details.fields ?? []) as FieldError[]) {
          form.setError(formPath(field.field) as never, { type: field.code, message: field.message });
        }
      }
      toaster.error({ title: t("admin.saveFailed"), description: errorMessage(error) });
    },
  });
  const remove = useMutation({
    mutationFn: () => adminApi.deleteNews(tokens, item!.id, item!.version),
    onSuccess: () => {
      toaster.success({ title: t("admin.news.deleted") });
      changed();
      onDone();
    },
    onError: (error) => {
      if (isApiError(error, "version_conflict")) return conflict();
      toaster.error({ title: t("admin.saveFailed"), description: errorMessage(error) });
    },
  });
  const [confirming, setConfirming] = useState(false);

  return (
    <FormProvider {...form}>
      <EditDrawer
        open
        title={item ? t("admin.news.editTitle") : t("admin.news.new")}
        onClose={onDone}
        footer={
          <>
            {item && (
              <Button
                variant={confirming ? "solid" : "ghost"}
                colorPalette="red"
                me="auto"
                loading={remove.isPending}
                onClick={() => (confirming ? remove.mutate() : setConfirming(true))}
              >
                <LuTrash2 /> {confirming ? t("admin.confirmRemove") : t("admin.news.remove")}
              </Button>
            )}
            <Button variant="ghost" onClick={onDone}>
              {t("admin.cancel")}
            </Button>
            <Button type="submit" form="news-form" colorPalette="brand" loading={save.isPending}>
              {item ? t("admin.save") : t("admin.news.publish")}
            </Button>
          </>
        }
      >
        <Stack asChild gap="4">
          <form id="news-form" noValidate onSubmit={form.handleSubmit((input) => save.mutate(input))}>
            <LocalizedField name="text" label={t("admin.news.text")} required multiline />
            <TextField name="date" label={t("admin.news.date")} type="date" required />
            <TextField name="url" label={t("admin.news.url")} type="url" />
            <VisibilityFields prefix="" />
          </form>
        </Stack>
      </EditDrawer>
    </FormProvider>
  );
}
