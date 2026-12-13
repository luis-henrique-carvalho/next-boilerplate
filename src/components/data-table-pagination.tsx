"use client";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type DataTablePaginationProps = {
  selectedCount: number;
  totalCount: number;
  pageSize: number;
  pageIndex: number;
  pageCount: number;
  canPreviousPage: boolean;
  canNextPage: boolean;
  onPageSizeChange: (size: number) => void;
  onPageIndexChange: (index: number) => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
};

export function DataTablePagination({
  selectedCount,
  totalCount,
  pageSize,
  pageIndex,
  pageCount,
  canPreviousPage,
  canNextPage,
  onPageSizeChange,
  onPageIndexChange,
  onPreviousPage,
  onNextPage,
}: DataTablePaginationProps) {
  const t = useTranslations("Dashboard.table.pagination");

  return (
    <div className="flex items-center justify-between px-4">
      <div className="hidden flex-1 text-sm text-muted-foreground lg:flex">
        {t("selectedRows", { selected: selectedCount, total: totalCount })}
      </div>
      <div className="flex w-full items-center gap-8 lg:w-fit">
        <div className="hidden items-center gap-2 lg:flex">
          <Label htmlFor="rows-per-page" className="text-sm font-medium">
            {t("rowsPerPage")}
          </Label>
          <Select
            value={`${pageSize}`}
            onValueChange={(value) => {
              onPageSizeChange(Number(value));
            }}
            items={[10, 20, 30, 40, 50].map((size) => ({
              label: `${size}`,
              value: `${size}`,
            }))}
          >
            <SelectTrigger size="sm" className="w-20" id="rows-per-page">
              <SelectValue placeholder={pageSize} />
            </SelectTrigger>
            <SelectContent side="top">
              <SelectGroup>
                {[10, 20, 30, 40, 50].map((size) => (
                  <SelectItem key={size} value={`${size}`}>
                    {size}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div className="flex w-fit items-center justify-center text-sm font-medium">
          {t("pageOf", { page: pageIndex + 1, total: pageCount })}
        </div>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <Button
            variant="outline"
            className="hidden h-8 w-8 p-0 lg:flex"
            onClick={() => onPageIndexChange(0)}
            disabled={!canPreviousPage}
          >
            <span className="sr-only">{t("firstPage")}</span>
            <ChevronsLeftIcon aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            className="size-8"
            size="icon"
            onClick={onPreviousPage}
            disabled={!canPreviousPage}
          >
            <span className="sr-only">{t("previousPage")}</span>
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            className="size-8"
            size="icon"
            onClick={onNextPage}
            disabled={!canNextPage}
          >
            <span className="sr-only">{t("nextPage")}</span>
            <ChevronRightIcon aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            className="hidden size-8 lg:flex"
            size="icon"
            onClick={() => onPageIndexChange(pageCount - 1)}
            disabled={!canNextPage}
          >
            <span className="sr-only">{t("lastPage")}</span>
            <ChevronsRightIcon aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
