import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CircleExample } from "@/components/examples/circle";
import { ExampleLinks, ExamplePage } from "@/components/examples/frame";
import { HonestExample } from "@/components/examples/honest";
import { ProblemExample } from "@/components/examples/problem";
import { TryExample } from "@/components/examples/try";
import { pageLocale } from "@/i18n/page";
import { isExample } from "@/lib/examples";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/examples/[who]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const { who } = await params;
  if (!isExample(who)) notFound();
  const t = await getTranslations({ locale, namespace: "Examples" });
  return {
    title: `${t(`${who}.title`)} (${t("strip")})`,
    description: t(`${who}.intro`),
    robots: { index: false },
  };
}

const PARTS = {
  try: TryExample,
  honest: HonestExample,
  circle: CircleExample,
  problem: ProblemExample,
};

export default async function OneExamplePage({ params }: PageProps<"/[locale]/examples/[who]">) {
  await pageLocale(params);
  const { who } = await params;
  if (!isExample(who)) notFound();
  const t = await getTranslations("Examples");
  const Part = PARTS[who];
  return (
    <ExamplePage title={t(`${who}.title`)} intro={t(`${who}.intro`)}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-16 gap-y-9 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        <Part />
      </div>
      <section className="flex flex-col gap-1.5">
        <h2 className="text-3xl">{t("more")}</h2>
        <ExampleLinks except={who} />
      </section>
    </ExamplePage>
  );
}
