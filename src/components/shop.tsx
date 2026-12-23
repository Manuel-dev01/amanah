"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ImagePlus, Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { api } from "@/lib/client/api";
import { shrinkImage } from "@/lib/client/shrink-image";
import { useErrorText } from "@/lib/client/use-error-text";
import type { ListingDraft } from "@/lib/listings/copilot";
import type { ListingView } from "@/lib/listings/service";
import { isPositiveAmount } from "@/lib/money";
import { ListingPhoto } from "./listing-photo";
import { Notice } from "./notice";
import { Failed, Loading } from "./states";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

const PHOTO = { maxEdge: 900, maxBase64: 390_000 };

export function Shop() {
  const t = useTranslations("Shop");
  const common = useTranslations("Common");
  const errorText = useErrorText();
  const [items, setItems] = useState<ListingView[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  // The new item appears at the top of the list, above where the form was.
  useEffect(() => {
    if (published) top.current?.scrollIntoView({ block: "center" });
  }, [published, items]);

  useEffect(() => {
    api<ListingView[]>("/api/listings").then(setItems, setError);
  }, []);

  if (error) return <Failed error={error} />;
  if (!items) return <Loading />;

  async function remove(id: string) {
    setProblem(null);
    setPublished(false);
    try {
      setItems(await api<ListingView[]>(`/api/listings/${id}`, { method: "DELETE" }));
    } catch (failure) {
      setProblem(errorText(failure));
    }
  }

  return (
    <div className="space-y-8">
      <div ref={top}>{published && <Notice live>{t("published")}</Notice>}</div>
      {items.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="bg-card flex items-center gap-4 rounded-xl p-3">
              <ListingPhoto item={item} alt={t("photoAlt", { title: item.title })} />
              <div className="min-w-0 flex-1">
                <p className="font-bold break-words">{item.title}</p>
                <p className="tabular-nums">{common("pi", { amount: item.price })}</p>
              </div>
              <Button
                variant="ghost"
                aria-label={t("removeItem", { title: item.title })}
                onClick={() => remove(item.id)}
              >
                {t("remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {problem && (
        <Notice tone="danger" live>
          {problem}
        </Notice>
      )}
      <NewListing
        key={items.length}
        onSaved={(saved) => {
          setItems(saved);
          setPublished(true);
        }}
      />
    </div>
  );
}

function NewListing({ onSaved }: { onSaved: (items: ListingView[]) => void }) {
  const t = useTranslations("Shop");
  const shield = useTranslations("Shield");
  const locale = useLocale();
  const errorText = useErrorText();
  const file = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [words, setWords] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState<"draft" | "save" | null>(null);
  const [drafted, setDrafted] = useState(false);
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

  async function run(kind: "draft" | "save", work: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(null);
    }
  }

  const draft = () =>
    run("draft", async () => {
      const result = await api<ListingDraft>("/api/listings/draft", {
        method: "POST",
        json: { words, photo, locale },
      });
      setTitle(result.title);
      setDescription(result.description);
      if (result.price && !price) setPrice(result.price);
      setDrafted(true);
    });

  function publish(event: FormEvent) {
    event.preventDefault();
    if (title.trim().length < 2 || !isPositiveAmount(price)) return setError(t("missing"));
    void run("save", async () => {
      onSaved(
        await api<ListingView[]>("/api/listings", {
          method: "POST",
          json: { title, description, price, photo },
        }),
      );
    });
  }

  return (
    <form onSubmit={publish} noValidate className="bg-card space-y-5 rounded-xl p-4">
      <h2 className="text-xl font-extrabold tracking-tight">{t("add")}</h2>
      <div className="flex items-center gap-4">
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element -- a local data URL
          <img
            src={`data:image/jpeg;base64,${photo}`}
            alt={t("yourPhoto")}
            className="size-24 rounded-lg object-cover"
          />
        )}
        <Button variant="outline" onClick={() => file.current?.click()}>
          <ImagePlus aria-hidden />
          {photo ? t("changePhoto") : t("photo")}
        </Button>
        <input ref={file} type="file" accept="image/*" hidden onChange={pickPhoto} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="words">{t("words")}</Label>
        <Input
          id="words"
          maxLength={500}
          value={words}
          onChange={(event) => setWords(event.target.value)}
          aria-describedby="words-hint"
        />
        <p id="words-hint" className="text-muted-foreground text-sm">
          {t("wordsHint")}
        </p>
        <Button
          variant="secondary"
          onClick={draft}
          disabled={busy !== null || (!photo && !words.trim())}
        >
          <Sparkles aria-hidden />
          {busy === "draft" ? t("drafting") : t("draft")}
        </Button>
      </div>
      {drafted && <Notice live>{t("drafted")}</Notice>}
      <div className="space-y-2">
        <Label htmlFor="title">{t("itemTitle")}</Label>
        <Input
          id="title"
          maxLength={80}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="description">{t("description")}</Label>
        <Textarea
          id="description"
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="price">{t("price")}</Label>
        <Input
          id="price"
          inputMode="decimal"
          autoComplete="off"
          value={price}
          onChange={(event) => setPrice(event.target.value.replace(",", "."))}
        />
      </div>
      {error && (
        <Notice tone="danger" live>
          {error}
        </Notice>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={busy !== null}>
        {t("publish")}
      </Button>
    </form>
  );
}
