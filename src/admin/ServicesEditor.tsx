import {
  Alert,
  Badge,
  Box,
  Button,
  Center,
  Checkbox,
  Field,
  HStack,
  IconButton,
  Spinner,
  Stack,
  Text,
} from "@chakra-ui/react";
import { DragDropProvider, useDragOperation, useDroppable } from "@dnd-kit/react";
import { OptimisticSortingPlugin } from "@dnd-kit/dom/sortable";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import { isApiError, toaster, useApiErrorMessage } from "@team6083/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Controller,
  FormProvider,
  get,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
  type UseFieldArrayReturn,
} from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  LuArrowDown,
  LuArrowUp,
  LuFolderPlus,
  LuGripVertical,
  LuPencil,
  LuPlus,
  LuTrash2,
} from "react-icons/lu";

import {
  type AdminServices,
  type FieldError,
  type ServicesDocument,
} from "../content-schema";
import { useTokenSource } from "../integrations/api";
import { adminApi, contentChanged, type Versioned } from "../integrations/content";
import { DEFAULT_ICON, LucideIcon } from "../services";
import { isLucideIcon, ServicesDocumentSchema } from "../services-document";
import { ContentTransfer } from "./ContentTransfer";
import {
  EditDrawer,
  LocalizedField,
  SelectField,
  TextField,
  VisibilityBadge,
  VisibilityFields,
} from "./fields";
import {
  categoryIdFrom,
  categoryIdProblem,
  effectiveVisibility,
  emptyCategory,
  emptyService,
  formPath,
  groupedIndexes,
  groupKeys,
  moveService,
  NO_CATEGORY,
  schemaResolver,
  servicesFromForm,
  servicesToForm,
  uniqueCategoryId,
  withoutCategory,
  type CategoryForm,
  type ServiceForm,
  type ServicesForm,
  type TextForm,
} from "./forms";
import { iconNameFrom } from "./icon-name";
import { IconField } from "./IconField";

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
  if (!query.data || isApiError(query.error, "unauthenticated") || isApiError(query.error, "forbidden")) {
    return (
      <Alert.Root status="error">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t("admin.loadFailed")}</Alert.Title>
          <Alert.Description>{errorMessage(query.error)}</Alert.Description>
        </Alert.Content>
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
          {t("home.retry")}
        </Button>
      </Alert.Root>
    );
  }
  return <ServicesFormView latest={query.data} />;
}

type Editing =
  | { kind: "service"; index: number; isNew: boolean }
  | { kind: "category"; index: number; isNew: boolean; originalId: string };

type Services = UseFieldArrayReturn<ServicesForm, "services">;
type Categories = UseFieldArrayReturn<ServicesForm, "categories">;

/** The text in the page's language, else the other one. */
function useDisplay() {
  const { i18n } = useTranslation();
  const zh = i18n.language === "zh-TW";
  return (text: TextForm | undefined) =>
    (zh ? text?.zh || text?.en : text?.en || text?.zh)?.trim() ?? "";
}

function ServicesFormView({ latest }: { latest: Versioned<AdminServices> }) {
  // Keep the draft and its original If-Match together across background refreshes.
  const [current, setCurrent] = useState(latest);
  const newer = latest.data.version > current.data.version;
  const { t } = useTranslation();
  const tokens = useTokenSource();
  const queryClient = useQueryClient();
  const errorMessage = useApiErrorMessage();
  const form = useForm<ServicesForm, unknown, ServicesDocument>({
    values: servicesToForm(current.data),
    resolver: schemaResolver(servicesFromForm, ServicesDocumentSchema),
  });
  const services = useFieldArray({ control: form.control, name: "services" });
  const categories = useFieldArray({ control: form.control, name: "categories" });
  const [editing, setEditing] = useState<Editing | null>(null);
  const { isDirty, isSubmitted, isValid } = form.formState;

  if (newer && !isDirty && !editing) setCurrent(latest);

  // Leaving the page with changes asks first.
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const save = useMutation({
    mutationFn: (doc: ServicesDocument) => adminApi.saveServices(tokens, doc, current.etag),
    onSuccess: (saved) => {
      setCurrent(saved);
      form.reset(servicesToForm(saved.data));
      queryClient.setQueryData(QUERY_KEY, saved);
      contentChanged();
      void queryClient.invalidateQueries({ queryKey: ["content"] });
      toaster.success({ title: t("admin.saved") });
    },
    onError: (error) => {
      if (isApiError(error, "version_conflict")) {
        toaster.error({ title: t("admin.conflict") });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
        return;
      }
      if (isApiError(error, "invalid_request")) {
        for (const field of (error.details.fields ?? []) as FieldError[]) {
          form.setError(formPath(field.field) as never, { type: field.code, message: field.message });
        }
      }
      toaster.error({ title: t("admin.saveFailed"), description: errorMessage(error) });
    },
  });

  const addService = (category = "") => {
    services.append({ ...emptyService(), category }, { shouldFocus: false });
    setEditing({ kind: "service", index: services.fields.length, isNew: true });
  };
  const addCategory = () => {
    const taken = form.getValues("categories").map((category) => category.id.trim());
    categories.append({ ...emptyCategory(), id: uniqueCategoryId("category", taken) }, { shouldFocus: false });
    setEditing({ kind: "category", index: categories.fields.length, isNew: true, originalId: "" });
  };

  return (
    <FormProvider {...form}>
      <Stack asChild gap="4">
        <form noValidate onSubmit={form.handleSubmit((doc) => save.mutate(doc))}>
          <HStack justify="space-between" align="center" gap="3" wrap="wrap">
            <Text color="fg.muted" textStyle="sm" flex="1" minW="16rem">
              {t("admin.services.hint")}
            </Text>
            <HStack gap="2" wrap="wrap">
              <ContentTransfer
                saved={current.data}
                hasUnsaved={isDirty}
                onImportServices={(doc) => {
                  setEditing(null);
                  // Unsaved changes against the saved version: Save or discard them.
                  form.reset(servicesToForm(doc), { keepDefaultValues: true });
                }}
              />
              <Button size="sm" variant="outline" onClick={addCategory}>
                <LuFolderPlus /> {t("admin.categories.add")}
              </Button>
              <Button size="sm" colorPalette="brand" onClick={() => addService()}>
                <LuPlus /> {t("admin.services.add")}
              </Button>
            </HStack>
          </HStack>

          {newer && isDirty && (
            <Alert.Root status="warning">
              <Alert.Indicator />
              <Alert.Description>{t("admin.services.newer")}</Alert.Description>
            </Alert.Root>
          )}

          <ServiceList
            services={services}
            categories={categories}
            onEditService={(index) => setEditing({ kind: "service", index, isNew: false })}
            onEditCategory={(index) =>
              setEditing({
                kind: "category",
                index,
                isNew: false,
                originalId: form.getValues(`categories.${index}.id`).trim(),
              })
            }
            onAddService={addService}
          />

          {(isDirty || (isSubmitted && !isValid)) && (
            <HStack
              position="sticky"
              bottom="0"
              zIndex="docked"
              py="3"
              px="4"
              mx="-4"
              bg="bg"
              borderTopWidth="1px"
              boxShadow="md"
              gap="3"
              wrap="wrap"
            >
              <Text flex="1" textStyle="sm" color={isSubmitted && !isValid ? "fg.error" : "fg.muted"}>
                {isSubmitted && !isValid ? t("admin.fixErrors") : t("admin.unsaved")}
              </Text>
              <Button variant="ghost" onClick={() => form.reset()} disabled={!isDirty}>
                {t("admin.discard")}
              </Button>
              <Button type="submit" colorPalette="brand" loading={save.isPending} disabled={newer}>
                {t("admin.save")}
              </Button>
            </HStack>
          )}
        </form>
      </Stack>

      {editing?.kind === "service" && (
        <ServiceDrawer
          index={editing.index}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onRemove={() => {
            setEditing(null);
            services.remove(editing.index);
          }}
        />
      )}
      {editing?.kind === "category" && (
        <CategoryDrawer
          index={editing.index}
          isNew={editing.isNew}
          originalId={editing.originalId}
          onClose={() => setEditing(null)}
          onRemove={() => {
            setEditing(null);
            const removed = form.getValues(`categories.${editing.index}`);
            const id = (editing.originalId || removed?.id || "").trim();
            // Its services move to Other, keeping who may see them.
            form.getValues("services").forEach((service, i) => {
              if (id && service.category.trim() === id) {
                form.setValue(`services.${i}`, withoutCategory(service, removed), { shouldDirty: true });
              }
            });
            categories.remove(editing.index);
          }}
        />
      )}
    </FormProvider>
  );
}

// ---- The list ----

function ServiceList({
  services,
  categories,
  onEditService,
  onEditCategory,
  onAddService,
}: {
  services: Services;
  categories: Categories;
  onEditService: (index: number) => void;
  onEditCategory: (index: number) => void;
  onAddService: (category?: string) => void;
}) {
  const { t } = useTranslation();
  const { control, getValues } = useFormContext<ServicesForm>();
  const serviceValues = useWatch({ control, name: "services" }) ?? [];
  const categoryValues = useWatch({ control, name: "categories" }) ?? [];
  const keys = groupKeys(categoryValues);
  const groups = groupedIndexes(serviceValues, keys);

  // Moves the dragged service in the form once it is dropped; the list is
  // rendered again from the form, in group order. Rows don't move while
  // dragging (no optimistic sorting): React owns the DOM, and the row a
  // service would land on shows a line instead.
  const drop = (from: { group: string; index: number }, to: { group: string; index?: number }) => {
    const current = getValues("services");
    const currentKeys = groupKeys(getValues("categories"));
    services.replace(moveService(current, currentKeys, from, to, getValues("categories")));
  };

  return (
    <DragDropProvider
      onDragEnd={(event) => {
        if (event.canceled) return;
        const { source, target } = event.operation;
        if (!isSortable(source)) return;
        const from = { group: String(source.group), index: source.index };
        if (!target || target.id === source.id) return;
        // Dropped on a row: to its place. On a group's empty space: to its end.
        if (isSortable(target)) {
          drop(from, { group: String(target.group), index: target.index });
        } else if (String(target.id).startsWith("group:")) {
          drop(from, { group: String(target.id).slice("group:".length) });
        }
      }}
    >
      <Stack gap="5">
        {keys.map((key) => {
          const categoryIndex =
            key === NO_CATEGORY
              ? -1
              : categoryValues.findIndex((category) => category.id.trim() === key);
          const indexes = groups.get(key) ?? [];
          return (
            <Stack key={key} gap="2">
              {categoryIndex >= 0 ? (
                <CategoryHeader
                  index={categoryIndex}
                  count={categories.fields.length}
                  value={categoryValues[categoryIndex]}
                  onEdit={() => onEditCategory(categoryIndex)}
                  onMove={(to) => categories.move(categoryIndex, to)}
                  onAdd={() => onAddService(key)}
                />
              ) : (
                <HStack px="1" minH="8">
                  <Text fontWeight="semibold" color="fg.muted">
                    {t("admin.services.other")}
                  </Text>
                </HStack>
              )}
              <GroupBody group={key}>
                {indexes.map((serviceIndex, groupIndex) => (
                  <ServiceRow
                    key={services.fields[serviceIndex]?.id ?? serviceIndex}
                    id={services.fields[serviceIndex]?.id ?? String(serviceIndex)}
                    index={serviceIndex}
                    groupIndex={groupIndex}
                    group={key}
                    value={serviceValues[serviceIndex]}
                    category={categoryIndex >= 0 ? categoryValues[categoryIndex] : undefined}
                    onEdit={() => onEditService(serviceIndex)}
                  />
                ))}
                {indexes.length === 0 && (
                  <Text textStyle="sm" color="fg.subtle" textAlign="center" py="3">
                    {key !== NO_CATEGORY
                      ? t("admin.categories.empty")
                      : keys.length > 1
                        ? t("admin.services.otherEmpty")
                        : t("admin.services.none")}
                  </Text>
                )}
              </GroupBody>
            </Stack>
          );
        })}
      </Stack>
    </DragDropProvider>
  );
}

/** A group's services; dropping on its empty space adds to its end. */
function GroupBody({ group, children }: { group: string; children: ReactNode }) {
  const { ref, isDropTarget } = useDroppable({
    id: `group:${group}`,
    type: "group",
    accept: "service",
    // Rows win over their group when both are under the pointer.
    collisionPriority: 1,
  });
  return (
    <Stack
      ref={ref}
      gap="1"
      p="1"
      rounded="lg"
      borderWidth="1px"
      borderStyle={isDropTarget ? "dashed" : "solid"}
      borderColor={isDropTarget ? "brand.solid" : "border.muted"}
      bg="bg.subtle"
    >
      {children}
    </Stack>
  );
}

function CategoryHeader({
  index,
  count,
  value,
  onEdit,
  onMove,
  onAdd,
}: {
  index: number;
  count: number;
  value: CategoryForm | undefined;
  onEdit: () => void;
  onMove: (to: number) => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  const display = useDisplay();
  const { formState } = useFormContext<ServicesForm>();
  const invalid = !!get(formState.errors, `categories.${index}`);
  const name = display(value?.name) || t("admin.categories.untitled");
  return (
    <HStack px="1" gap="2" minH="8" wrap="wrap">
      <Text fontWeight="semibold" truncate>
        {name}
      </Text>
      {value && <VisibilityBadge visibility={value.visibility} roles={value.roles} groups={value.groups} />}
      {invalid && (
        <Badge variant="solid" colorPalette="red">
          {t("admin.needsFix")}
        </Badge>
      )}
      <HStack gap="0" ms="auto">
        <IconButton
          size="xs"
          variant="ghost"
          aria-label={t("admin.categories.moveUp", { name })}
          disabled={index === 0}
          onClick={() => onMove(index - 1)}
        >
          <LuArrowUp />
        </IconButton>
        <IconButton
          size="xs"
          variant="ghost"
          aria-label={t("admin.categories.moveDown", { name })}
          disabled={index === count - 1}
          onClick={() => onMove(index + 1)}
        >
          <LuArrowDown />
        </IconButton>
        <IconButton size="xs" variant="ghost" aria-label={t("admin.services.addTo", { name })} onClick={onAdd}>
          <LuPlus />
        </IconButton>
        <IconButton size="xs" variant="ghost" aria-label={t("admin.categories.edit", { name })} onClick={onEdit}>
          <LuPencil />
        </IconButton>
      </HStack>
    </HStack>
  );
}

function hostOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return url;
  }
}

/** A service's badge as the home page applies it: its category may narrow it. */
function EffectiveBadge({ service, category }: { service: ServiceForm; category: CategoryForm | undefined }) {
  const { t } = useTranslation();
  const { shown, by } = effectiveVisibility(service, category);
  // Only the visibility fields: a service's own note would clash with the props.
  const { visibility, roles, groups } = shown;
  if (by === "service") return <VisibilityBadge visibility={visibility} roles={roles} groups={groups} />;
  return (
    <VisibilityBadge
      visibility={visibility}
      roles={roles}
      groups={groups}
      suffix={by === "category" ? t("admin.services.byCategory") : t("admin.services.andCategory")}
      hint={by === "category" ? t("admin.services.byCategoryHint") : t("admin.services.andCategoryHint")}
    />
  );
}

function ServiceRow({
  id,
  index,
  groupIndex,
  group,
  value,
  category,
  onEdit,
}: {
  id: string;
  index: number;
  groupIndex: number;
  group: string;
  value: ServiceForm | undefined;
  category: CategoryForm | undefined;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const display = useDisplay();
  const { formState } = useFormContext<ServicesForm>();
  const { ref, handleRef, isDragging, isDropTarget } = useSortable({
    id,
    index: groupIndex,
    group,
    type: "service",
    accept: "service",
    plugins: (defaults) => defaults.filter((plugin) => plugin !== OptimisticSortingPlugin),
  });
  const { source } = useDragOperation();
  const below = !!source && isSortable(source) && String(source.group) === group && source.index < groupIndex;
  const invalid = !!get(formState.errors, `services.${index}`);
  const name = display(value?.name) || t("admin.services.untitled");
  const icon = iconNameFrom(value?.icon ?? "");
  return (
    <HStack
      ref={ref}
      gap="2"
      px="2"
      py="1.5"
      bg="bg"
      rounded="md"
      borderWidth="1px"
      borderColor={invalid ? "border.error" : "transparent"}
      shadow="xs"
      opacity={isDragging ? 0.6 : 1}
      // Where the dragged service will go: in this row's place, so above it,
      // or below it when it comes from higher up in the same group.
      boxShadow={
        isDropTarget && !isDragging
          ? `0 ${below ? "" : "-"}3px 0 0 var(--chakra-colors-brand-solid)`
          : undefined
      }
      cursor="pointer"
      _hover={{ borderColor: invalid ? "border.error" : "border.emphasized" }}
      onClick={onEdit}
    >
      <IconButton
        ref={handleRef}
        size="xs"
        variant="ghost"
        color="fg.subtle"
        cursor="grab"
        aria-label={t("admin.dragHandle", { name })}
        onClick={(event) => event.stopPropagation()}
      >
        <LuGripVertical />
      </IconButton>
      <Center boxSize="8" rounded="md" bg="bg.muted" color="fg.muted" flexShrink="0">
        <LucideIcon name={isLucideIcon(icon) ? icon : DEFAULT_ICON} />
      </Center>
      <Stack gap="0" flex="1" minW="0">
        <HStack gap="2" minW="0">
          <Text fontWeight="medium" truncate>
            {name}
          </Text>
          {value?.beta && (
            <Badge size="sm" variant="outline">
              beta
            </Badge>
          )}
          {invalid && (
            <Badge size="sm" variant="solid" colorPalette="red">
              {t("admin.needsFix")}
            </Badge>
          )}
        </HStack>
        <Text textStyle="xs" color="fg.muted" truncate>
          {value?.url ? hostOf(value.url) : t("admin.services.noUrl")}
        </Text>
      </Stack>
      <Box flexShrink="0">{value && <EffectiveBadge service={value} category={category} />}</Box>
      <IconButton
        size="xs"
        variant="ghost"
        aria-label={t("admin.services.edit", { name })}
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

// ---- Editing one item ----

/** Delete, asking once more before it does. */
function RemoveButton({ onRemove, label }: { onRemove: () => void; label: string }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  return (
    <Button
      variant={confirming ? "solid" : "ghost"}
      colorPalette="red"
      onClick={() => (confirming ? onRemove() : setConfirming(true))}
      me="auto"
    >
      <LuTrash2 /> {confirming ? t("admin.confirmRemove") : label}
    </Button>
  );
}

function ServiceDrawer({
  index,
  isNew,
  onClose,
  onRemove,
}: {
  index: number;
  isNew: boolean;
  onClose: () => void;
  onRemove: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { control, getValues, setValue } = useFormContext<ServicesForm>();
  const categories = useWatch({ control, name: "categories" }) ?? [];
  const categoryId = (useWatch({ control, name: `services.${index}.category` }) ?? "").trim();
  const category = categoryId ? categories.find((item) => item.id.trim() === categoryId) : undefined;
  const zh = i18n.language === "zh-TW";
  const categoryOptions = [
    { value: "", label: t("admin.services.noCategory") },
    ...categories
      .filter((category) => category.id.trim())
      .map((category) => ({
        value: category.id.trim(),
        label: (zh ? category.name.zh : "") || category.name.en || category.name.zh || category.id,
      })),
  ];

  const openedIn = useRef(getValues(`services.${index}.category`)?.trim() ?? "");

  // A new service left empty goes away again.
  const close = () => {
    const service = getValues(`services.${index}`);
    if (isNew && service && !service.url.trim() && !service.name.en.trim() && !service.name.zh.trim()) {
      onRemove();
      return;
    }
    // Taken out of its category: keep who may see it rather than turning public.
    if (service && openedIn.current && !service.category.trim()) {
      const left = getValues("categories").find((category) => category.id.trim() === openedIn.current);
      setValue(`services.${index}`, withoutCategory(service, left), { shouldDirty: true });
    }
    onClose();
  };

  return (
    <EditDrawer
      open
      title={isNew ? t("admin.services.new") : t("admin.services.editTitle")}
      onClose={close}
      footer={
        <>
          <RemoveButton onRemove={onRemove} label={t("admin.services.remove")} />
          <Button colorPalette="brand" onClick={close}>
            {t("admin.done")}
          </Button>
        </>
      }
    >
      <TextField
        name={`services.${index}.url`}
        label={t("admin.services.url")}
        helper={t("admin.services.urlHelp")}
        type="url"
        required
      />
      <LocalizedField name={`services.${index}.name`} label={t("admin.services.name")} required />
      <LocalizedField
        name={`services.${index}.description`}
        label={t("admin.services.serviceDescription")}
        multiline
      />
      <SelectField
        name={`services.${index}.category`}
        label={t("admin.services.category")}
        options={categoryOptions}
      />
      <IconField name={`services.${index}.icon`} label={t("admin.services.icon")} />
      <VisibilityFields
        prefix={`services.${index}.`}
        publicLabel={category ? t("admin.services.followCategory") : undefined}
        helper={category ? t("admin.services.followCategoryHelp") : t("admin.services.noCategoryPublic")}
      />
      <LocalizedField name={`services.${index}.note`} label={t("admin.services.note")} multiline />
      <Controller
        control={control}
        name={`services.${index}.beta`}
        render={({ field: beta }) => (
          <Field.Root>
            <Checkbox.Root checked={beta.value} onCheckedChange={(event) => beta.onChange(event.checked === true)}>
              <Checkbox.HiddenInput onBlur={beta.onBlur} />
              <Checkbox.Control />
              <Checkbox.Label>{t("admin.services.beta")}</Checkbox.Label>
            </Checkbox.Root>
          </Field.Root>
        )}
      />
    </EditDrawer>
  );
}

function CategoryDrawer({
  index,
  isNew,
  originalId,
  onClose,
  onRemove,
}: {
  index: number;
  isNew: boolean;
  originalId: string;
  onClose: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { control, getValues, setValue, getFieldState, setError, clearErrors } = useFormContext<ServicesForm>();
  const english = useWatch({ control, name: `categories.${index}.name.en` });
  const idTouched = useRef(false);

  // A new category's ID follows its English heading until someone edits it.
  useEffect(() => {
    if (!isNew || idTouched.current || getFieldState(`categories.${index}.id`).isDirty) return;
    const taken = getValues("categories")
      .filter((_, i) => i !== index)
      .map((category) => category.id.trim());
    const id = uniqueCategoryId(categoryIdFrom(english ?? "") || "category", taken);
    setValue(`categories.${index}.id`, id);
  }, [english, isNew, index, getValues, setValue, getFieldState]);

  /** Services follow their category when its ID changes. */
  const moveServices = (from: string, to: string) => {
    if (!from || from === to) return;
    getValues("services").forEach((service, i) => {
      if (service.category.trim() === from) {
        setValue(`services.${i}.category`, to, { shouldDirty: true });
      }
    });
  };

  const close = () => {
    const category = getValues(`categories.${index}`);
    if (isNew && category && !category.name.en.trim() && !category.name.zh.trim()) {
      onRemove();
      return;
    }
    // A blank or taken ID would hide the category from the list: fix it here.
    const others = getValues("categories")
      .filter((_, i) => i !== index)
      .map((other) => other.id);
    const problem = categoryIdProblem(category?.id ?? "", others);
    if (problem) {
      setError(`categories.${index}.id`, {
        // Not a known field error type, so the message below shows as it is.
        type: "manual",
        message: problem === "required" ? t("admin.categories.idRequired") : t("admin.categories.idTaken"),
      });
      return;
    }
    clearErrors(`categories.${index}.id`);
    moveServices(originalId, category?.id.trim() ?? "");
    onClose();
  };

  return (
    <EditDrawer
      open
      title={isNew ? t("admin.categories.new") : t("admin.categories.editTitle")}
      onClose={close}
      footer={
        <>
          <RemoveButton
            onRemove={onRemove}
            label={t("admin.categories.remove")}
          />
          <Button colorPalette="brand" onClick={close}>
            {t("admin.done")}
          </Button>
        </>
      }
    >
      <LocalizedField name={`categories.${index}.name`} label={t("admin.categories.name")} required />
      <VisibilityFields prefix={`categories.${index}.`} />
      <Text textStyle="sm" color="fg.muted" mt="-2">
        {t("admin.categories.visibilityHelp")}
      </Text>
      <Box onInput={() => (idTouched.current = true)}>
        <TextField
          name={`categories.${index}.id`}
          label={t("admin.categories.id")}
          helper={t("admin.categories.idHelp")}
          required
        />
      </Box>
      <Text textStyle="sm" color="fg.muted">
        {t("admin.categories.removeHelp")}
      </Text>
    </EditDrawer>
  );
}
