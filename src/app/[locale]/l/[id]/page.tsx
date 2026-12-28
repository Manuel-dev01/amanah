import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ListingPhoto } from "@/components/listing-photo";
import { ListingReport } from "@/components/listing-report";
import { PayForItem } from "@/components/pay-from-page";
import { RememberInvite } from "@/components/remember-invite";
import { PersonHead, ProblemLine, RecordNotes, TrustSentence } from "@/components/record";
import { People } from "@/components/people";
import { getPathname, Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page";
import { itemPreview, loadItem } from "@/lib/link-previews";
import { siteUrl } from "@/lib/site";
import { cn } from "@/lib/cn";

/** One thing for sale, where the code on its picture leads. Works signed out. */
export const dynamic = "force-dynamic";

type Props = PageProps<"/[locale]/l/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  return itemPreview(locale, (await params).id);
}

export default async function ItemPage({ params }: Props) {
  const locale = await pageLocale(params);
  const { id } = await params;
  const found = await loadItem(id);
  if (!found) notFound();
  const { item, trust } = found;
  const [t, common, signIn] = await Promise.all([
    getTranslations("Trust"),
    getTranslations("Common"),
    getTranslations("SignIn"),
  ]);
  const name = trust.username;
  const count = trust.independentCounterparties;
  return (
    <article className="page flex flex-1 flex-col gap-5 pt-2.5 pb-7">
      <RememberInvite username={name} />
      <Link href="/" className="display flex min-h-12 items-center self-start text-2xl">
        Amanah
      </Link>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-12 gap-y-6 md:grid-cols-2">
        <section className="flex flex-col gap-3">
          <ListingPhoto
            item={item}
            className={cn(
              "size-auto w-full rounded-2xl",
              item.hasPhoto ? "aspect-4/3" : "aspect-5/2",
            )}
          />
          <h1 className="text-4xl leading-tight text-balance break-words">{item.title}</h1>
          <p className="display text-4xl">{common("pi", { amount: item.price })}</p>
          {item.description && <p className="text-lg break-words">{item.description}</p>}
          <p className="text-soft text-sm">{t("wroteThis", { name })}</p>
        </section>
        <section className="flex flex-col gap-3">
          <PersonHead trust={trust} />
          <h2 className="text-3xl">
            {trust.settledTrades === 0 ? t("newTitle") : t("people", { count })}
          </h2>
          <People count={count} problems={trust.problems} />
          <p>{trust.settledTrades === 0 ? t("newBody") : <TrustSentence trust={trust} />}</p>
          <RecordNotes trust={trust} />
          <ProblemLine
            problems={trust.problems}
            givenBack={trust.problemsGivenBack}
            earlier={trust.earlierProblems}
            plain
          />
          <Link
            href={`/u/${name}`}
            className="flex min-h-12 items-center self-start font-bold underline underline-offset-4"
          >
            {t("wholeRecord", { name })}
          </Link>
          <PayForItem
            username={name}
            listing={item}
            canBePaid={trust.canBePaid}
            url={siteUrl() + getPathname({ locale, href: `/l/${id}` })}
          />
        </section>
      </div>
      <ListingReport id={item.id} title={item.title} />
      <p className="text-soft mt-auto text-sm">{signIn("independent")}</p>
    </article>
  );
}
