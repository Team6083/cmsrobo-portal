import {
  Badge,
  CloseButton,
  Drawer,
  Field,
  Input,
  NativeSelect,
  Portal,
  Stack,
  Textarea,
} from "@chakra-ui/react";
import type { ReactNode } from "react";
import {
  get,
  useFormContext,
  useWatch,
  type FieldValues,
  type Path,
} from "react-hook-form";
import { useTranslation } from "react-i18next";

import { VISIBILITIES } from "../content-schema";

/** The message for a field error, in the page's language when the code is a known one. */
export function useFieldError(name: string): string | undefined {
  const { t } = useTranslation();
  const { formState } = useFormContext();
  const error = get(formState.errors, name) as
    { type?: string; message?: string } | undefined;
  if (!error) return undefined;
  return t(`admin.fieldErrors.${error.type}`, {
    defaultValue: error.message ?? t("admin.fieldErrors.invalid"),
  });
}

type FieldProps = {
  name: string;
  label: ReactNode;
  helper?: ReactNode;
  required?: boolean;
};

export function TextField({
  name,
  label,
  helper,
  required,
  type = "text",
}: FieldProps & { type?: string }) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return (
    <Field.Root invalid={!!error} required={required}>
      <Field.Label>
        {label}
        {required && <Field.RequiredIndicator />}
      </Field.Label>
      <Input type={type} {...register(name)} />
      {helper && !error && <Field.HelperText>{helper}</Field.HelperText>}
      {error && <Field.ErrorText>{error}</Field.ErrorText>}
    </Field.Root>
  );
}

/** English and Chinese, one above the other; one alone shows in every language. */
export function LocalizedField({
  name,
  label,
  required,
  multiline,
}: FieldProps & { multiline?: boolean }) {
  const { t } = useTranslation();
  const { register } = useFormContext();
  return (
    <Stack gap="3">
      {(["en", "zh"] as const).map((lang) => (
        <LocalizedBox
          key={lang}
          name={`${name}.${lang}`}
          label={
            <>
              {label} · {t(`admin.lang.${lang}`)}
            </>
          }
          required={required && lang === "en"}
          multiline={multiline}
          register={register}
        />
      ))}
    </Stack>
  );
}

function LocalizedBox({
  name,
  label,
  required,
  multiline,
  register,
}: FieldProps & {
  multiline?: boolean;
  register: ReturnType<typeof useFormContext>["register"];
}) {
  const error = useFieldError(name);
  return (
    <Field.Root invalid={!!error} required={required}>
      <Field.Label>
        {label}
        {required && <Field.RequiredIndicator />}
      </Field.Label>
      {multiline ? (
        <Textarea autoresize rows={2} {...register(name)} />
      ) : (
        <Input {...register(name)} />
      )}
      {error && <Field.ErrorText>{error}</Field.ErrorText>}
    </Field.Root>
  );
}

export function SelectField({
  name,
  label,
  options,
  helper,
}: FieldProps & { options: { value: string; label: string }[] }) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return (
    <Field.Root invalid={!!error}>
      <Field.Label>{label}</Field.Label>
      <NativeSelect.Root>
        <NativeSelect.Field {...register(name)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
      {helper && <Field.HelperText>{helper}</Field.HelperText>}
      {error && <Field.ErrorText>{error}</Field.ErrorText>}
    </Field.Root>
  );
}

/** Who may see an item; restricted asks for roles or groups. */
export function VisibilityFields<F extends FieldValues>({
  prefix,
  publicLabel,
  helper,
}: {
  prefix: string;
  /** In place of "Everyone", e.g. for a service that follows its category. */
  publicLabel?: string;
  helper?: string;
}) {
  const { t } = useTranslation();
  const visibility = useWatch({
    name: `${prefix}visibility` as Path<F>,
  }) as string;
  return (
    <Stack gap="3">
      <SelectField
        name={`${prefix}visibility`}
        label={t("admin.visibility.label")}
        helper={helper}
        options={VISIBILITIES.map((value) => ({
          value,
          label: value === "public" && publicLabel ? publicLabel : t(`admin.visibility.${value}`),
        }))}
      />
      {visibility === "restricted" && (
        <Stack gap="3">
          <MultiLineField
            name={`${prefix}groups`}
            label={t("admin.visibility.groups")}
            helper={t("admin.visibility.groupsHelp")}
          />
          <MultiLineField
            name={`${prefix}roles`}
            label={t("admin.visibility.roles")}
            helper={t("admin.visibility.rolesHelp")}
          />
        </Stack>
      )}
    </Stack>
  );
}

function MultiLineField({ name, label, helper }: FieldProps) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return (
    <Field.Root invalid={!!error}>
      <Field.Label>{label}</Field.Label>
      <Textarea autoresize rows={2} fontFamily="mono" {...register(name)} />
      {helper && <Field.HelperText>{helper}</Field.HelperText>}
      {error && <Field.ErrorText>{error}</Field.ErrorText>}
    </Field.Root>
  );
}

/** Who may see an item, as a short badge for a list row. */
export function VisibilityBadge({
  visibility,
  roles,
  groups,
  suffix: extra,
  hint,
}: {
  visibility: string;
  roles: string;
  groups: string;
  /** Said after the setting, with its brackets, e.g. that it comes from the category. */
  suffix?: string;
  /** The tooltip. */
  hint?: string;
}) {
  const { t } = useTranslation();
  const suffix = extra ?? "";
  if (visibility === "public") {
    return (
      <Badge variant="subtle" colorPalette="gray" title={hint}>
        {t("admin.visibility.public")}
        {suffix}
      </Badge>
    );
  }
  if (visibility === "signed_in") {
    return (
      <Badge variant="subtle" colorPalette="blue" title={hint}>
        {t("admin.visibility.signed_in")}
        {suffix}
      </Badge>
    );
  }
  const names = [...groups.split(/[\n,]/), ...roles.split(/[\n,]/)]
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) {
    return (
      <Badge variant="subtle" colorPalette="red" title={hint}>
        {t("admin.visibility.restrictedNone")}
        {suffix}
      </Badge>
    );
  }
  return (
    <Badge variant="subtle" colorPalette="orange" title={[...names, ...(hint ? ["", hint] : [])].join("\n")}>
      {names[0]}
      {names.length > 1 && ` +${names.length - 1}`}
      {suffix}
    </Badge>
  );
}

/** A side panel for editing one item; closing it keeps what was typed. */
export function EditDrawer({
  open,
  title,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(event) => {
        if (!event.open) onClose();
      }}
      size={{ base: "full", md: "md" }}
    >
      <Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content>
            <Drawer.Header>
              <Drawer.Title>{title}</Drawer.Title>
            </Drawer.Header>
            <Drawer.Body>
              <Stack gap="4">{children}</Stack>
            </Drawer.Body>
            {footer && <Drawer.Footer>{footer}</Drawer.Footer>}
            <Drawer.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Drawer.CloseTrigger>
          </Drawer.Content>
        </Drawer.Positioner>
      </Portal>
    </Drawer.Root>
  );
}
