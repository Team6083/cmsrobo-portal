import type { ReactNode } from "react";
import {
  LuArchive,
  LuBookOpen,
  LuChartLine,
  LuClock,
  LuFolderGit2,
  LuKeyRound,
  LuLink,
  LuMail,
  LuMessagesSquare,
  LuPrinter,
  LuScanBarcode,
  LuTag,
} from "react-icons/lu";

import type { LocalizedText, ServiceIcon } from "./content-schema";

export const SERVICE_ICON: Record<ServiceIcon, ReactNode> = {
  archive: <LuArchive />,
  book: <LuBookOpen />,
  chart: <LuChartLine />,
  clock: <LuClock />,
  folder: <LuFolderGit2 />,
  key: <LuKeyRound />,
  link: <LuLink />,
  mail: <LuMail />,
  message: <LuMessagesSquare />,
  printer: <LuPrinter />,
  scan: <LuScanBarcode />,
  tag: <LuTag />,
};

/** Content text in the current language, else English, else whatever is there. */
export function localize(text: LocalizedText, language: string): string {
  if (typeof text === "string") return text;
  return text[language] ?? text.en ?? Object.values(text)[0] ?? "";
}
