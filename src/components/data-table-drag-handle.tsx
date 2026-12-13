"use client";

import { useSortable } from "@dnd-kit/sortable";
import { GripVerticalIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function DragHandle({ id }: { id: number }) {
  const t = useTranslations("Dashboard.table");
  const { attributes, listeners } = useSortable({
    id,
  });

  return (
    <Button
      {...attributes}
      {...listeners}
      variant="ghost"
      size="icon"
      className="size-7 text-muted-foreground hover:bg-transparent"
    >
      <GripVerticalIcon
        className="size-3 text-muted-foreground"
        aria-hidden="true"
      />
      <span className="sr-only">{t("dragToReorder")}</span>
    </Button>
  );
}
