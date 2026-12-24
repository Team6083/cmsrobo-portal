import { Combobox, createListCollection, Field, InputGroup, Link } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useController } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";

import { DEFAULT_ICON, LucideIcon } from "../services";
import { isLucideIcon } from "../services-document";
import { useFieldError } from "./fields";
import { iconNameFrom } from "./icon-name";
import { searchIcons, type IconTags } from "./icon-search";

/** A Lucide icon's name, typed or picked from the ones that match. */
export function IconField({ name, label }: { name: string; label: string }) {
  const { t } = useTranslation();
  const {
    field: { ref, value, onChange, onBlur },
  } = useController({ name });
  const error = useFieldError(name);
  const typed = (value as string | undefined) ?? "";
  const icon = iconNameFrom(typed);
  // Several hundred KB, so only once someone edits a service; names alone work without it.
  const { data: tags } = useQuery<IconTags>({
    queryKey: ["lucide-tags"],
    queryFn: async () => (await import("lucide-static/tags.json")).default,
    staleTime: Infinity,
  });
  const collection = useMemo(() => createListCollection({ items: searchIcons(typed, tags) }), [typed, tags]);

  return (
    <Field.Root invalid={!!error}>
      <Combobox.Root
        collection={collection}
        inputValue={typed}
        onInputValueChange={(event) => onChange(event.inputValue)}
        value={isLucideIcon(icon) ? [icon] : []}
        onValueChange={(event) => {
          if (event.value[0]) onChange(event.value[0]);
        }}
        allowCustomValue
        // "replace" would empty the input when typing on past a name that is an icon (book-open).
        selectionBehavior="preserve"
        openOnClick
        invalid={!!error}
      >
        <Combobox.Label>{label}</Combobox.Label>
        <Combobox.Control>
          <InputGroup startElement={<LucideIcon name={isLucideIcon(icon) ? icon : DEFAULT_ICON} />}>
            <Combobox.Input
              ref={ref}
              onBlur={onBlur}
              placeholder={t("admin.services.defaultIcon")}
              autoCapitalize="none"
              spellCheck={false}
            />
          </InputGroup>
          <Combobox.IndicatorGroup>
            <Combobox.ClearTrigger onClick={() => onChange("")} />
            <Combobox.Trigger />
          </Combobox.IndicatorGroup>
        </Combobox.Control>
        {/* Not in a Portal: the drawer it is in would treat a click there as outside. */}
        <Combobox.Positioner>
          <Combobox.Content>
            <Combobox.Empty>{t("admin.services.iconNone")}</Combobox.Empty>
            {collection.items.map((item) => (
              <Combobox.Item key={item} item={item} justifyContent="flex-start">
                <LucideIcon name={item} />
                {item}
                <Combobox.ItemIndicator ms="auto" />
              </Combobox.Item>
            ))}
          </Combobox.Content>
        </Combobox.Positioner>
      </Combobox.Root>
      {error ? (
        <Field.ErrorText>{t("admin.services.iconUnknown")}</Field.ErrorText>
      ) : (
        <Field.HelperText>
          <Trans
            i18nKey="admin.services.iconHelp"
            components={{
              lucide: <Link href="https://lucide.dev/icons" target="_blank" rel="noreferrer" variant="underline" />,
            }}
          />
        </Field.HelperText>
      )}
    </Field.Root>
  );
}
