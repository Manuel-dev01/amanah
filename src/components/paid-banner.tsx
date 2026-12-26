import { DrawnTick } from "./lines";

/** Big enough to read across a market table. */
export function PaidBanner({ title, sum }: { title: string; sum: string }) {
  return (
    <header className="bg-line px-4 pt-6 pb-5 text-white">
      <div role="status" className="mx-auto flex max-w-lg flex-col gap-2 px-0">
        <div className="flex items-center gap-3.5">
          <DrawnTick />
          <h1 className="text-6xl">{title}</h1>
        </div>
        <p className="text-xl font-semibold break-words">{sum}</p>
      </div>
    </header>
  );
}
