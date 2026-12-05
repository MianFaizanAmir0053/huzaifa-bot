import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { AnchorButton, LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAppBaseUrl } from "@/config/env";
import { getLandingPageForAdmin, listDropSignups, loadPickerProducts, SIGNUPS_MAX } from "@/landing/admin-queries";
import { KARACHI_DATE_TIME, landingHref, pageState, toKarachiInput } from "@/landing/pages";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { deleteLandingPage, markDropSignup, removeDropSignup, saveLandingPage } from "../actions";
import { CoverUploader } from "../_components/cover-uploader";
import { DeletePage } from "../_components/delete-page";
import { DropSignups } from "../_components/drop-signups";
import { PageForm } from "../_components/page-form";
import { PageStateBadge } from "../_components/page-state-badge";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireAdmin();
  const found = await getLandingPageForAdmin((await params).id);
  return { title: found ? found.page.title : "Landing page" };
}

export default async function LandingPageEditor({ params }: Props) {
  await requireAdmin();
  const { id } = await params;
  const [found, products, signups] = await Promise.all([getLandingPageForAdmin(id), loadPickerProducts(), listDropSignups(id)]);
  if (!found) notFound();
  const { page, dropsReady } = found;
  const state = pageState(page);
  const href = landingHref(page.slug);
  const base = getAppBaseUrl();

  return (
    <PageBody className="mx-auto w-full max-w-4xl">
      <PageHeader
        title={page.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <PageStateBadge page={page} />
            <span className="break-all">{href}</span>
          </span>
        }
        actions={
          <>
            <LinkButton variant="ghost" href="/admin/landing-pages">All pages</LinkButton>
            <AnchorButton variant="outline" href={href} target="_blank" rel="noopener">
              <ExternalLink data-icon="inline-start" aria-hidden="true" />
              {state === "live" ? "View page" : "Preview"}
            </AnchorButton>
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle><h2>Cover photo</h2></CardTitle>
          <CardDescription>
            A wide photo works best: it sits next to the title on computers and above it on phones. Without one, the page opens with the title alone.
            {page.isDrop ? " Before a drop opens, this is the only picture people see." : null}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CoverUploader pageId={page.id} imageUrl={page.heroImagePath ? productImagePublicUrl(page.heroImagePath) : null} />
        </CardContent>
      </Card>

      <PageForm
        page={page}
        products={products}
        initialMode={state}
        scheduledAt={state === "scheduled" && page.publishedAt ? toKarachiInput(page.publishedAt) : ""}
        dropsReady={dropsReady}
        action={saveLandingPage.bind(null, page.id)}
      />

      {signups && (page.isDrop || signups.length) ? (
        <DropSignups
          title={page.title}
          slug={page.slug}
          url={base ? `${base}${href}` : null}
          open={state === "live"}
          opensLabel={state === "scheduled" && page.publishedAt ? KARACHI_DATE_TIME.format(new Date(page.publishedAt)) : null}
          signups={signups}
          capped={signups.length >= SIGNUPS_MAX}
          mark={markDropSignup.bind(null, page.id)}
          remove={removeDropSignup.bind(null, page.id)}
        />
      ) : null}

      <Card className="ring-destructive/30">
        <CardHeader>
          <CardTitle><h2>Delete</h2></CardTitle>
          <CardDescription>To take the page down for a while, switch it to Draft instead: the link starts working again when you publish it.</CardDescription>
        </CardHeader>
        <CardContent>
          <DeletePage title={page.title} action={deleteLandingPage.bind(null, page.id)} />
        </CardContent>
      </Card>
    </PageBody>
  );
}
