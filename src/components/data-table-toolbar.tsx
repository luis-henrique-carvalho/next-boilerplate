"use client";

import { ChevronDownIcon, Columns3Icon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

export type DataTableToggleableColumn = {
  id: string;
  isVisible: boolean;
  onToggleVisibility: (visible: boolean) => void;
};

export function DataTableToolbar({
  columns,
}: {
  columns: DataTableToggleableColumn[];
}) {
  const t = useTranslations("Dashboard.table");

  const viewOptions = [
    { label: t("toolbar.views.outline"), value: "outline" },
    { label: t("toolbar.views.pastPerformance"), value: "past-performance" },
    { label: t("toolbar.views.keyPersonnel"), value: "key-personnel" },
    { label: t("toolbar.views.focusDocuments"), value: "focus-documents" },
  ];

  return (
    <div className="flex items-center justify-between px-4 lg:px-6">
      <Label htmlFor="view-selector" className="sr-only">
        {t("toolbar.viewLabel")}
      </Label>
      <Select defaultValue="outline" items={viewOptions}>
        <SelectTrigger
          className="flex w-fit @4xl/main:hidden"
          size="sm"
          id="view-selector"
        >
          <SelectValue placeholder={t("toolbar.selectView")} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {viewOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <TabsList className="hidden **:data-[slot=badge]:size-5 **:data-[slot=badge]:rounded-full **:data-[slot=badge]:bg-muted-foreground/30 **:data-[slot=badge]:px-1 @4xl/main:flex">
        <TabsTrigger value="outline">{t("toolbar.views.outline")}</TabsTrigger>
        <TabsTrigger value="past-performance">
          {t("toolbar.views.pastPerformance")}{" "}
          <Badge variant="secondary">3</Badge>
        </TabsTrigger>
        <TabsTrigger value="key-personnel">
          {t("toolbar.views.keyPersonnel")} <Badge variant="secondary">2</Badge>
        </TabsTrigger>
        <TabsTrigger value="focus-documents">
          {t("toolbar.views.focusDocuments")}
        </TabsTrigger>
      </TabsList>
      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            <Columns3Icon data-icon="inline-start" aria-hidden="true" />
            {t("toolbar.columns")}
            <ChevronDownIcon data-icon="inline-end" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36">
            {columns.map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                checked={column.isVisible}
                onCheckedChange={(value) => column.onToggleVisibility(!!value)}
              >
                {t.has(`columns.${column.id}`)
                  ? t(`columns.${column.id}`)
                  : column.id}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="outline" size="sm">
          <PlusIcon aria-hidden="true" />
          <span className="hidden lg:inline">{t("toolbar.addSection")}</span>
        </Button>
      </div>
    </div>
  );
}
