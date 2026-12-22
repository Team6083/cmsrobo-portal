import {
  Field,
  Input,
  NativeSelect,
  SimpleGrid,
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

/** English and Chinese side by side; one alone shows in every language. */
export function LocalizedField({
  name,
  label,
  required,
  multiline,
}: FieldProps & { multiline?: boolean }) {
  const { t } = useTranslation();
  const { register } = useFormContext();
  return (
    <SimpleGrid columns={{ base: 1, md: 2 }} gap="3">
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
    </SimpleGrid>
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
      {error && <Field.ErrorText>{error}</Field.ErrorText>}
    </Field.Root>
  );
}

/** Who may see an item; restricted asks for roles or groups. */
export function VisibilityFields<F extends FieldValues>({
  prefix,
}: {
  prefix: string;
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
        options={VISIBILITIES.map((value) => ({
          value,
          label: t(`admin.visibility.${value}`),
        }))}
      />
      {visibility === "restricted" && (
        <SimpleGrid columns={{ base: 1, md: 2 }} gap="3">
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
        </SimpleGrid>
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
