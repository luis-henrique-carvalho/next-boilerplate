import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { ChartAreaInteractive } from "@/components/chart-area-interactive";
import { DataTable } from "@/components/data-table";
import { TableCellViewer } from "@/components/data-table-cell-viewer";
import type { DashboardTableRow } from "@/components/data-table-schema";
import { SectionCards } from "@/components/section-cards";
import { loadMessages } from "@/i18n/messages";

const ptBrMessages = await loadMessages("pt-BR");

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

import type * as RechartsModule from "recharts";

vi.mock("recharts", async () => {
  const actual = await vi.importActual<typeof RechartsModule>("recharts");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 800, height: 300 }}>{children}</div>
    ),
  };
});

const sampleRows: DashboardTableRow[] = [
  {
    id: 1,
    header: "Cover page",
    type: "Cover page",
    status: "In Process",
    target: "18",
    limit: "5",
    reviewer: "Eddie Lake",
  },
  {
    id: 2,
    header: "Executive summary",
    type: "Narrative",
    status: "Done",
    target: "10",
    limit: "13",
    reviewer: "Assign reviewer",
  },
];

describe("Dashboard widgets i18n (pt-BR)", () => {
  it("renders SectionCards in pt-BR without leftover English demo copy", () => {
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBrMessages}>
        <SectionCards />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText("Receita total")).toBeTruthy();
    expect(screen.getByText("Novos clientes")).toBeTruthy();
    expect(screen.getByText("Contas ativas")).toBeTruthy();
    expect(screen.getByText("Taxa de crescimento")).toBeTruthy();

    expect(screen.queryByText("Total Revenue")).toBeNull();
    expect(screen.queryByText("Visitors for the last 6 months")).toBeNull();
    expect(screen.queryByText("New Customers")).toBeNull();
  });

  it("renders ChartAreaInteractive in pt-BR without leftover English demo copy", () => {
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBrMessages}>
        <ChartAreaInteractive />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText("Total de visitantes")).toBeTruthy();
    expect(screen.getByText("Total dos últimos 3 meses")).toBeTruthy();

    expect(screen.queryByText("Total Visitors")).toBeNull();
    expect(screen.queryByText("Last 3 months")).toBeNull();
  });

  it("renders DataTable, toolbar, and pagination in pt-BR without English labels", () => {
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBrMessages}>
        <DataTable data={sampleRows} />
      </NextIntlClientProvider>,
    );

    expect(screen.getAllByText("Estrutura").length).toBeGreaterThan(0);
    expect(screen.getByText("Colunas")).toBeTruthy();
    expect(screen.getByText("Adicionar seção")).toBeTruthy();
    expect(screen.getByText("Tipo de seção")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Revisor" })).toBeTruthy();
    expect(screen.getByText("Página 1 de 1")).toBeTruthy();

    expect(screen.queryByText("Section Type")).toBeNull();
    expect(screen.queryByText("Rows per page")).toBeNull();
    expect(screen.queryByText("Add Section")).toBeNull();
  });

  it("opens TableCellViewer in pt-BR with localized select labels and reviewer placeholder", async () => {
    const row: DashboardTableRow = {
      id: 3,
      header: "System Architecture",
      type: "Technical content",
      status: "In Process",
      target: "12",
      limit: "8",
      reviewer: "Assign reviewer",
    };

    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBrMessages}>
        <TableCellViewer item={row} />
      </NextIntlClientProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "System Architecture" }),
    );

    expect(await screen.findByText("Conteúdo técnico")).toBeTruthy();
    expect(screen.getByText("Em andamento")).toBeTruthy();
    expect(screen.getByText("Selecionar revisor")).toBeTruthy();

    expect(screen.queryByText("Technical content")).toBeNull();
    expect(screen.queryByText("In Process")).toBeNull();
    expect(screen.queryByText("Assign reviewer")).toBeNull();
  });
});
