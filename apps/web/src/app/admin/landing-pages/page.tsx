import { ExternalLink, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/auth/admin";
import { LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listLandingPagesForAdmin } from "@/landing/admin-queries";
import { LANDING_MIGRATION, landingHref } from "@/landing/pages";
import { PageStateBadge } from "./_components/page-state-badge";

export const metadata: Metadata = { title: "Landing pages" };

const LINK = "font-medium underline-offset-4 hover:underline";
const UPDATED = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });

export default async function LandingPagesPage() {
  await requireAdmin();
  const list = await listLandingPagesForAdmin();
  const newButton = (
    <LinkButton href="/admin/landing-pages/new">
      <Plus data-icon="inline-start" aria-hidden="true" /> New page
    </LinkButton>
  );

  return (
    <PageBody>
      <PageHeader
        title="Landing pages"
        description="Collection and campaign pages, each with its own link to share on Instagram, TikTok and WhatsApp. Prices and stock on them are always the live ones."
        actions={list.ok ? newButton : null}
      />

      {!list.ok ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Landing pages are off</EmptyTitle>
            <EmptyDescription>Apply the database migration {LANDING_MIGRATION} in Supabase to switch them on.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : list.pages.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No landing pages yet</EmptyTitle>
            <EmptyDescription>Make one for your next collection, sale or Eid edit: a cover photo, a few lines and the products to go with it.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{newButton}</EmptyContent>
        </Empty>
      ) : (
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead scope="col" className="pl-4">Page</TableHead>
                <TableHead scope="col">Link</TableHead>
                <TableHead scope="col" className="text-right">Products</TableHead>
                <TableHead scope="col">Status</TableHead>
                <TableHead scope="col" className="pr-4">Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.pages.map((page) => (
                <TableRow key={page.id}>
                  <TableCell className="pl-4">
                    <Link href={`/admin/landing-pages/${page.id}`} className={LINK}>{page.title}</Link>
                    {page.eyebrow ? <div className="text-xs text-muted-foreground">{page.eyebrow}</div> : null}
                  </TableCell>
                  <TableCell>
                    <a href={landingHref(page.slug)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                      {landingHref(page.slug)}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{page.productIds.length}</TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1.5">
                      <PageStateBadge page={page} />
                      {page.isDrop ? <Badge variant="outline">Drop</Badge> : null}
                      {page.featured ? <Badge variant="outline">Featured</Badge> : null}
                    </span>
                  </TableCell>
                  <TableCell className="pr-4 text-muted-foreground">{UPDATED.format(new Date(page.updatedAt))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </PageBody>
  );
}
