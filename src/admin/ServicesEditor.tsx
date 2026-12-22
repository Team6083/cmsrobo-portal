import {
  Alert,
  Button,
  Card,
  Center,
  Checkbox,
  Field,
  HStack,
  IconButton,
  SimpleGrid,
  Spinner,
  Stack,
  Text,
} from "@chakra-ui/react";
import {
  isApiError,
  TitleBar,
  toaster,
  useApiErrorMessage,
} from "@team6083/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Controller,
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
} from "react-hook-form";
import { useTranslation } from "react-i18next";
import { LuArrowDown, LuArrowUp, LuPlus, LuTrash2 } from "react-icons/lu";

import {
  SERVICE_ICONS,
  ServicesDocumentSchema,
  type FieldError,
  type ServicesDocument,
} from "../content-schema";
import { useTokenSource } from "../integrations/api";
import { adminApi, contentChanged, type Versioned } from "../integrations/content";
import type { AdminServices } from "../content-schema";
import {
  LocalizedField,
  SelectField,
  TextField,
  VisibilityFields,
} from "./fields";
import {
  emptyCategory,
  emptyService,
  formPath,
  schemaResolver,
  servicesFromForm,
  servicesToForm,
  type ServicesForm,
} from "./forms";

const QUERY_KEY = ["admin", "services"];

/** Every category and service, edited together and saved as one. */
export function ServicesEditor() {
  const { t } = useTranslation();
  const tokens = useTokenSource();
  const errorMessage = useApiErrorMessage();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) => adminApi.services(tokens, signal),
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
  // A new version (after saving or reloading) starts a fresh form.
  return <ServicesFormView key={query.data.etag} current={query.data} />;
}

function ServicesFormView({ current }: { current: Versioned<AdminServices> }) {
  const { t } = useTranslation();
  const tokens = useTokenSource();
  const queryClient = useQueryClient();
  const errorMessage = useApiErrorMessage();
  const form = useForm<ServicesForm, unknown, ServicesDocument>({
    defaultValues: servicesToForm(current.data),
    resolver: schemaResolver(servicesFromForm, ServicesDocumentSchema),
  });

  const save = useMutation({
    mutationFn: (doc: ServicesDocument) =>
      adminApi.saveServices(tokens, doc, current.etag),
    onSuccess: (saved) => {
      queryClient.setQueryData(QUERY_KEY, saved);
      contentChanged();
      void queryClient.invalidateQueries({ queryKey: ["content"] });
      toaster.success({ title: t("admin.saved") });
    },
    onError: (error) => {
      if (isApiError(error, "version_conflict")) {
        toaster.error({
          title: t("admin.conflict"),
          description: t("admin.conflictDescription"),
        });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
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
    <FormProvider {...form}>
      <Stack asChild gap="8">
        <form
          noValidate
          onSubmit={form.handleSubmit((doc) => save.mutate(doc))}
        >
          <CategoriesSection />
          <ServicesSection />
          <HStack
            position="sticky"
            bottom="0"
            py="3"
            bg="bg"
            borderTopWidth="1px"
            gap="3"
          >
            <Button type="submit" colorPalette="brand" loading={save.isPending}>
              {t("admin.save")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => form.reset()}
              disabled={!form.formState.isDirty}
            >
              {t("admin.discard")}
            </Button>
            {form.formState.isSubmitted && !form.formState.isValid && (
              <Text color="fg.error" textStyle="sm">
                {t("admin.fixErrors")}
              </Text>
            )}
          </HStack>
        </form>
      </Stack>
    </FormProvider>
  );
}

function MoveButtons({
  index,
  count,
  move,
  remove,
}: {
  index: number;
  count: number;
  move: (from: number, to: number) => void;
  remove: (index: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <HStack gap="1">
      <IconButton
        size="xs"
        variant="ghost"
        aria-label={t("admin.moveUp")}
        disabled={index === 0}
        onClick={() => move(index, index - 1)}
      >
        <LuArrowUp />
      </IconButton>
      <IconButton
        size="xs"
        variant="ghost"
        aria-label={t("admin.moveDown")}
        disabled={index === count - 1}
        onClick={() => move(index, index + 1)}
      >
        <LuArrowDown />
      </IconButton>
      <IconButton
        size="xs"
        variant="ghost"
        colorPalette="red"
        aria-label={t("admin.remove")}
        onClick={() => remove(index)}
      >
        <LuTrash2 />
      </IconButton>
    </HStack>
  );
}

function CategoriesSection() {
  const { t } = useTranslation();
  const { control } = useFormContext<ServicesForm>();
  const { fields, append, move, remove } = useFieldArray({
    control,
    name: "categories",
  });
  return (
    <Stack gap="3">
      <TitleBar
        level={2}
        title={t("admin.categories.title")}
        description={t("admin.categories.description")}
        end={
          <Button
            size="sm"
            variant="outline"
            onClick={() => append(emptyCategory())}
          >
            <LuPlus /> {t("admin.categories.add")}
          </Button>
        }
      />
      {fields.length === 0 && (
        <Text color="fg.muted">{t("admin.categories.none")}</Text>
      )}
      {fields.map((field, index) => (
        <Card.Root key={field.id} size="sm">
          <Card.Body gap="3">
            <HStack justify="space-between">
              <Text fontWeight="medium">
                {t("admin.categories.item", { n: index + 1 })}
              </Text>
              <MoveButtons
                index={index}
                count={fields.length}
                move={move}
                remove={remove}
              />
            </HStack>
            <TextField
              name={`categories.${index}.id`}
              label={t("admin.categories.id")}
              helper={t("admin.categories.idHelp")}
              required
            />
            <LocalizedField
              name={`categories.${index}.name`}
              label={t("admin.categories.name")}
              required
            />
            <VisibilityFields prefix={`categories.${index}.`} />
          </Card.Body>
        </Card.Root>
      ))}
    </Stack>
  );
}

function ServicesSection() {
  const { t, i18n } = useTranslation();
  const { control } = useFormContext<ServicesForm>();
  const { fields, append, move, remove } = useFieldArray({
    control,
    name: "services",
  });
  const categories = useWatch({ control, name: "categories" }) ?? [];
  const categoryOptions = [
    { value: "", label: t("admin.services.noCategory") },
    ...categories
      .filter((category) => category.id.trim())
      .map((category) => ({
        value: category.id.trim(),
        label:
          (i18n.language === "zh-TW" ? category.name.zh : "") ||
          category.name.en ||
          category.name.zh ||
          category.id,
      })),
  ];
  const iconOptions = [
    { value: "", label: t("admin.services.defaultIcon") },
    ...SERVICE_ICONS.map((icon) => ({ value: icon, label: icon })),
  ];

  return (
    <Stack gap="3">
      <TitleBar
        level={2}
        title={t("admin.services.title")}
        description={t("admin.services.description")}
        end={
          <Button
            size="sm"
            variant="outline"
            onClick={() => append(emptyService())}
          >
            <LuPlus /> {t("admin.services.add")}
          </Button>
        }
      />
      {fields.length === 0 && (
        <Text color="fg.muted">{t("admin.services.none")}</Text>
      )}
      {fields.map((field, index) => (
        <Card.Root key={field.id} size="sm">
          <Card.Body gap="3">
            <HStack justify="space-between">
              <ServiceHeading index={index} />
              <MoveButtons
                index={index}
                count={fields.length}
                move={move}
                remove={remove}
              />
            </HStack>
            <TextField
              name={`services.${index}.url`}
              label={t("admin.services.url")}
              type="url"
              required
            />
            <LocalizedField
              name={`services.${index}.name`}
              label={t("admin.services.name")}
              required
            />
            <LocalizedField
              name={`services.${index}.description`}
              label={t("admin.services.serviceDescription")}
              multiline
            />
            <LocalizedField
              name={`services.${index}.note`}
              label={t("admin.services.note")}
              multiline
            />
            <SimpleGrid columns={{ base: 1, md: 3 }} gap="3" alignItems="end">
              <SelectField
                name={`services.${index}.category`}
                label={t("admin.services.category")}
                options={categoryOptions}
              />
              <SelectField
                name={`services.${index}.icon`}
                label={t("admin.services.icon")}
                options={iconOptions}
              />
              <Controller
                control={control}
                name={`services.${index}.beta`}
                render={({ field: beta }) => (
                  <Field.Root>
                    <Checkbox.Root
                      checked={beta.value}
                      onCheckedChange={(event) =>
                        beta.onChange(event.checked === true)
                      }
                    >
                      <Checkbox.HiddenInput onBlur={beta.onBlur} />
                      <Checkbox.Control />
                      <Checkbox.Label>
                        {t("admin.services.beta")}
                      </Checkbox.Label>
                    </Checkbox.Root>
                  </Field.Root>
                )}
              />
            </SimpleGrid>
            <VisibilityFields prefix={`services.${index}.`} />
          </Card.Body>
        </Card.Root>
      ))}
    </Stack>
  );
}

function ServiceHeading({ index }: { index: number }) {
  const { t } = useTranslation();
  const name = useWatch<ServicesForm>({ name: `services.${index}.name` }) as
    { en: string; zh: string } | undefined;
  return (
    <Text fontWeight="medium">
      {name?.en || name?.zh || t("admin.services.untitled")}
    </Text>
  );
}
