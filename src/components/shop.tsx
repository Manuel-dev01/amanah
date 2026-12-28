"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getPathname, Link } from "@/i18n/navigation";
import { api, ApiFailure } from "@/lib/client/api";
import { publicOrigin } from "@/lib/client/share";
import { newId } from "@/lib/client/new-id";
import { shrinkImage } from "@/lib/client/shrink-image";
import { useErrorText } from "@/lib/client/use-error-text";
import { useWallet } from "@/lib/client/use-wallet";
import type { ListingDraft } from "@/lib/listings/copilot";
import type { ListingView, MyListings } from "@/lib/listings/service";
import { isPositiveAmount } from "@/lib/money";
import { AddWalletFirst } from "./connect-wallet";
import { Screen, TabScreen, TabTitle } from "./frame";
import { Icon } from "./icons";
import { ListingPhoto } from "./listing-photo";
import { ErrorLine, Notice } from "./notice";
import { SharePicture } from "./share-picture";
import { usePublicRecord } from "./share-record";
import { Failed, Loading } from "./states";
import { Button, buttonVariants } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

const PHOTO = { maxEdge: 900, maxBase64: 390_000 };

export function Shop() {
  const [mine, setMine] = useState<MyListings | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [adding, setAdding] = useState(false);
  const [published, setPublished] = useState<ListingView | null>(null);
  const [posting, setPosting] = useState<ListingView | null>(null);
  const load = useCallback(() => {
    api<MyListings>("/api/listings").then(setMine, setError);
  }, []);
  useEffect(load, [load]);

  if (error) {
    return (
      <Failed
        error={error}
        retry={() => {
          setError(null);
          load();
        }}
      />
    );
  }
  if (!mine) return <Loading />;
  if (posting) return <PostItem item={posting} onBack={() => setPosting(null)} />;
  if (published) {
    return (
      <Published
        item={published}
        isPublic={mine.isPublic}
        onPost={() => {
          setPublished(null);
          setPosting(published);
        }}
        onBack={() => setPublished(null)}
      />
    );
  }
  if (adding) {
    return (
      <AddThing
        onClose={() => setAdding(false)}
        onSaved={(saved, id) => {
          setMine(saved);
          setAdding(false);
          setPublished(saved.items.find((item) => item.id === id) ?? saved.items[0]);
        }}
      />
    );
  }
  return (
    <MyThings mine={mine} onChange={setMine} onAdd={() => setAdding(true)} onPost={setPosting} />
  );
}

function MyThings({
  mine,
  onChange,
  onAdd,
  onPost,
}: {
  mine: MyListings;
  onChange: (mine: MyListings) => void;
  onAdd: () => void;
  onPost: (item: ListingView) => void;
}) {
  const t = useTranslations("Shop");
  const common = useTranslations("Common");
  const errorText = useErrorText();
  const pro = useTranslations("Pro");
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { wallet } = useWallet();
  const [error, setError] = useState<string | null>(null);
  const { items, limit } = mine;
  const full = items.length >= limit;

  async function remove(id: string) {
    setError(null);
    setBusy(true);
    try {
      onChange(await api<MyListings>(`/api/listings/${id}`, { method: "DELETE" }));
      setRemoving(null);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <TabScreen header={<TabTitle>{t("title")}</TabTitle>}>
      {items.length === 0 ? (
        <div className="flex flex-1 flex-col justify-center gap-3.5">
          <span className="text-line grid size-30 place-items-center rounded-3xl bg-[#ffe0d9]">
            <Icon name="things" className="size-20" />
          </span>
          <h2 className="text-3xl">{t("emptyTitle")}</h2>
          <p className="text-lg">{t("emptyBody")}</p>
        </div>
      ) : (
        <ul>
          {items.map((item, i) => (
            <li key={item.id} className="border-t py-2">
              <div className="flex min-h-17 flex-wrap items-center gap-3">
                <ListingPhoto item={item} tint={i} className="size-17" />
                <div className="min-w-0 flex-1 basis-24">
                  <p className="font-bold break-words">{item.title}</p>
                  <p className="display text-xl">{common("pi", { amount: item.price })}</p>
                  {item.hidden && (
                    <p className="text-problem text-sm font-semibold">{t("hidden")}</p>
                  )}
                </div>
                <Button
                  size="icon"
                  variant="link"
                  aria-label={t("removeItem", { title: item.title })}
                  aria-expanded={removing === item.id}
                  onClick={() => setRemoving(removing === item.id ? null : item.id)}
                >
                  <Icon name="bin" />
                </Button>
              </div>
              {!item.hidden && removing !== item.id && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2 w-full"
                  onClick={() => onPost(item)}
                >
                  <Icon name="share" />
                  <span className="min-w-0 break-words">{t("post", { title: item.title })}</span>
                </Button>
              )}
              {removing === item.id && (
                <div className="pair pt-2">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => remove(item.id)}
                    disabled={busy}
                  >
                    {t("remove")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRemoving(null)}
                    disabled={busy}
                  >
                    {t("keep")}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
      {items.length > 0 && wallet && !wallet.address && !wallet.payout && (
        <AddWalletFirst returning={wallet.returning} />
      )}
      <Button onClick={onAdd} disabled={full}>
        <Icon name="plus" />
        {t("add")}
      </Button>
      <p className="text-soft text-sm">
        {t("used", { count: items.length, limit })} {full && t("full")}
      </p>
      {full && (
        <Link href="/pro" className={buttonVariants({ variant: "outline" })}>
          {pro("seeMore")}
        </Link>
      )}
    </TabScreen>
  );
}

function Published({
  item,
  isPublic,
  onPost,
  onBack,
}: {
  item: ListingView;
  isPublic: boolean;
  onPost: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("Shop");
  return (
    <Screen
      arrive
      title=""
      onBack={onBack}
      className="justify-center"
      actions={
        <>
          <Button onClick={onPost}>
            <Icon name="share" />
            {t("postThis")}
          </Button>
          <Button variant="link" size="sm" onClick={onBack}>
            {t("backToThings")}
          </Button>
        </>
      }
    >
      <ListingPhoto item={item} className="size-33 rounded-3xl" />
      <h1 className="text-4xl">{t("published")}</h1>
      <p className="text-lg break-words">
        {t(isPublic ? "publishedBody" : "publishedPrivate", {
          title: item.title,
          amount: item.price,
        })}
      </p>
    </Screen>
  );
}

/** A picture with the price and a code, for the groups where people sell. */
function PostItem({ item, onBack }: { item: ListingView; onBack: () => void }) {
  const t = useTranslations("Shop");
  const locale = useLocale();
  const { ask, notes } = usePublicRecord();
  const url = publicOrigin() + getPathname({ locale, href: `/l/${item.id}` });
  return (
    <SharePicture
      title={t("postTitle")}
      src={`/api/post/${item.id}?locale=${locale}`}
      filename={`amanah-${item.id.slice(0, 8)}.png`}
      alt={t("postAlt", { title: item.title, amount: item.price })}
      link={url}
      message={t("postText", { title: item.title, amount: item.price, url })}
      onBack={onBack}
      instead={ask}
    >
      {notes}
      <Notice>{t("postEach")}</Notice>
    </SharePicture>
  );
}

/** A photo and a few words, then a draft to check. Writing it by hand works too. */
function AddThing({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (mine: MyListings, id: string) => void;
}) {
  const t = useTranslations("Shop");
  const shield = useTranslations("Shield");
  const locale = useLocale();
  const errorText = useErrorText();
  const file = useRef<HTMLInputElement>(null);
  // The same for every try, so a lost answer can't publish it twice.
  const [id] = useState(newId);
  const [step, setStep] = useState<"start" | "drafting" | "check">("start");
  const [photo, setPhoto] = useState<string | null>(null);
  const [words, setWords] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [drafted, setDrafted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    setError(null);
    try {
      setPhoto((await shrinkImage(picked, PHOTO)).data);
    } catch {
      setError(shield("badImage"));
    }
  }

  function writeMyself() {
    setError(null);
    setDrafted(false);
    if (!title) setTitle(words.trim().slice(0, 80));
    setStep("check");
  }

  async function draft(event: FormEvent) {
    event.preventDefault();
    if (!photo && !words.trim()) return setError(t("needSomething"));
    setError(null);
    setStep("drafting");
    try {
      const result = await api<ListingDraft>("/api/listings/draft", {
        method: "POST",
        json: { words, photo, locale },
        timeout: 75_000,
      });
      setTitle(result.title);
      setDescription(result.description);
      setDrafted(true);
      setStep("check");
    } catch (failure) {
      // No helper is no reason to stop: carry on with an empty form.
      if (failure instanceof ApiFailure && failure.reason === "copilot_unavailable") writeMyself();
      else setStep("start");
      setError(errorText(failure));
    }
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (title.trim().length < 2 || !isPositiveAmount(price)) return setError(t("missing"));
    setBusy(true);
    setError(null);
    try {
      onSaved(
        await api<MyListings>("/api/listings", {
          method: "POST",
          json: { id, title, description, price, photo },
          timeout: 60_000,
        }),
        id,
      );
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  const picture = photo && (
    // eslint-disable-next-line @next/next/no-img-element -- a local data URL
    <img
      src={`data:image/jpeg;base64,${photo}`}
      alt={t("yourPhoto")}
      className={
        step === "check" ? "size-21 rounded-xl object-cover" : "size-37 rounded-3xl object-cover"
      }
    />
  );

  if (step === "drafting") return <Loading title={t("drafting")} body={t("draftingBody")} />;
  if (step === "start") {
    return (
      <form onSubmit={draft} noValidate className="flex flex-1 flex-col">
        <Screen
          arrive
          heading
          title={t("add")}
          onBack={onClose}
          actions={
            <>
              <Button type="submit">{t("draft")}</Button>
              <Button variant="link" size="sm" onClick={writeMyself}>
                {t("myself")}
              </Button>
            </>
          }
        >
          <button
            type="button"
            onClick={() => file.current?.click()}
            className="border-line bg-wash flex min-h-55 flex-col items-center justify-center gap-2.5 rounded-2xl border-3 border-dashed p-4 text-center text-lg font-bold"
          >
            {picture || <Icon name="camera" className="size-11" />}
            {photo ? t("changePhoto") : t("photo")}
          </button>
          <input ref={file} type="file" accept="image/*" hidden onChange={pickPhoto} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="words">{t("words")}</Label>
            <Input
              id="words"
              maxLength={500}
              placeholder={t("wordsExample")}
              value={words}
              onChange={(event) => {
                setError(null);
                setWords(event.target.value);
              }}
              aria-describedby="words-hint"
            />
            <p id="words-hint" className="text-soft text-sm">
              {t("wordsHint")}
            </p>
          </div>
          {error && <ErrorLine>{error}</ErrorLine>}
        </Screen>
      </form>
    );
  }

  return (
    <form onSubmit={publish} noValidate className="flex flex-1 flex-col">
      <Screen
        arrive
        heading
        title={t("checkTitle")}
        onBack={() => setStep("start")}
        actions={
          <>
            {error && <ErrorLine>{error}</ErrorLine>}
            <Button type="submit" disabled={busy}>
              {t("publish")}
            </Button>
            <Button variant="link" size="sm" onClick={onClose}>
              {t("throwAway")}
            </Button>
          </>
        }
      >
        {(picture || drafted) && (
          <div className="flex items-center gap-3">
            {picture}
            {drafted && (
              <Notice className="bg-care flex-1">
                <b>{t("byAi")}</b> {t("byAiBody")}
              </Notice>
            )}
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="title">{t("itemTitle")}</Label>
          <Input
            id="title"
            maxLength={80}
            value={title}
            onChange={(event) => {
              setError(null);
              setTitle(event.target.value);
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="description">{t("description")}</Label>
          <Textarea
            id="description"
            maxLength={500}
            value={description}
            onChange={(event) => {
              setError(null);
              setDescription(event.target.value);
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="price">{t("price")}</Label>
          <Input
            id="price"
            inputMode="decimal"
            autoComplete="off"
            value={price}
            onChange={(event) => {
              setError(null);
              setPrice(event.target.value.replace(",", "."));
            }}
            aria-describedby="price-hint"
          />
          <p id="price-hint" className="text-soft text-sm">
            {t("priceHint")}
          </p>
        </div>
        <Link href="/terms" className="text-soft self-start py-3 text-sm underline">
          {t("rules")}
        </Link>
      </Screen>
    </form>
  );
}
